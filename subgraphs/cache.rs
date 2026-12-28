//! Answers repeated subgraph requests from memory, so that executing GraphQL
//! in the subgraphs doesn't limit the throughput of the gateway being measured.
//!
//! The subgraphs answer the same request with the same bytes every time. The
//! cache checks that instead of trusting it: a response is only served from
//! memory after two real executions returned the same thing, and after that
//! one in `verify_every` requests is still executed and compared.

use axum::{
    body::{to_bytes, Body, Bytes},
    extract::Request,
    http::{header, HeaderMap, HeaderValue, StatusCode, Uri},
    response::{IntoResponse, Response},
};
use std::{
    collections::{hash_map::Entry, HashMap},
    future::Future,
    sync::{
        atomic::{AtomicU64, Ordering},
        RwLock,
    },
};

/// Enough for every fetch of the load test. A gateway that never sends the
/// same body twice fills it up, and its requests are executed from then on.
const MAX_ENTRIES: usize = 10_000;
const MAX_BODY_BYTES: usize = 16 * 1024 * 1024;

/// Everything in a request that the response can depend on.
#[derive(Hash, PartialEq, Eq)]
struct Key {
    uri: Uri,
    accept: Option<HeaderValue>,
    content_type: Option<HeaderValue>,
    body: Bytes,
}

#[derive(Clone, PartialEq)]
struct Stored {
    status: StatusCode,
    headers: HeaderMap,
    body: Bytes,
}

impl IntoResponse for Stored {
    fn into_response(self) -> Response {
        (self.status, self.headers, self.body).into_response()
    }
}

enum State {
    ExecutedOnce(Stored),
    Verified(Stored),
    /// Two executions returned different responses.
    NotRepeatable,
}

pub struct ResponseCache {
    entries: RwLock<HashMap<Key, State>>,
    verify_every: u64,
    requests: AtomicU64,
    hits: AtomicU64,
    mismatches: AtomicU64,
}

impl ResponseCache {
    pub fn new(verify_every: u64) -> Self {
        ResponseCache {
            entries: RwLock::default(),
            verify_every: verify_every.max(1),
            requests: AtomicU64::new(0),
            hits: AtomicU64::new(0),
            mismatches: AtomicU64::new(0),
        }
    }

    pub async fn respond<F, R>(&self, request: Request, execute: F) -> Response
    where
        F: FnOnce(Request) -> R,
        R: Future<Output = Response>,
    {
        let (parts, body) = request.into_parts();
        let Ok(body) = to_bytes(body, MAX_BODY_BYTES).await else {
            return (StatusCode::BAD_REQUEST, "could not read the body").into_response();
        };
        let key = Key {
            uri: parts.uri.clone(),
            accept: parts.headers.get(header::ACCEPT).cloned(),
            content_type: parts.headers.get(header::CONTENT_TYPE).cloned(),
            body: body.clone(),
        };

        let request_number = self.requests.fetch_add(1, Ordering::Relaxed) + 1;
        if !request_number.is_multiple_of(self.verify_every) {
            if let Some(State::Verified(stored)) = self.entries.read().unwrap().get(&key) {
                self.hits.fetch_add(1, Ordering::Relaxed);
                return stored.clone().into_response();
            }
        }

        let response = execute(Request::from_parts(parts, Body::from(body))).await;
        let (parts, body) = response.into_parts();
        let Ok(body) = to_bytes(body, usize::MAX).await else {
            return StatusCode::INTERNAL_SERVER_ERROR.into_response();
        };
        let stored = Stored {
            status: parts.status,
            headers: parts.headers,
            body,
        };
        self.record(key, &stored);
        stored.into_response()
    }

    fn record(&self, key: Key, executed: &Stored) {
        let mut entries = self.entries.write().unwrap();
        let full = entries.len() >= MAX_ENTRIES;
        match entries.entry(key) {
            Entry::Vacant(entry) => {
                if !full {
                    entry.insert(State::ExecutedOnce(executed.clone()));
                }
            }
            Entry::Occupied(mut entry) => match entry.get() {
                State::ExecutedOnce(stored) if stored == executed => {
                    entry.insert(State::Verified(executed.clone()));
                }
                State::Verified(stored) if stored == executed => {}
                State::NotRepeatable => {}
                State::ExecutedOnce(_) | State::Verified(_) => {
                    self.mismatches.fetch_add(1, Ordering::Relaxed);
                    entry.insert(State::NotRepeatable);
                }
            },
        }
    }

    /// Starts counting from zero. The stored responses stay.
    pub fn reset_stats(&self) {
        for counter in [&self.requests, &self.hits, &self.mismatches] {
            counter.store(0, Ordering::Relaxed);
        }
    }

    /// Requests and hits since the last reset, as JSON.
    pub fn stats(&self) -> String {
        format!(
            r#"{{"requests":{},"hits":{},"mismatches":{},"stored":{}}}"#,
            self.requests.load(Ordering::Relaxed),
            self.hits.load(Ordering::Relaxed),
            self.mismatches.load(Ordering::Relaxed),
            self.entries.read().unwrap().len()
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{accounts, inventory, products, reviews};
    use async_graphql::Executor;
    use async_graphql_axum::GraphQL;
    use tower::ServiceExt;

    const NEVER: u64 = u64::MAX;

    fn request(body: &str) -> Request {
        Request::post("/subgraph")
            .header(header::CONTENT_TYPE, "application/json")
            .body(Body::from(body.to_string()))
            .unwrap()
    }

    async fn stored(response: Response) -> Stored {
        let (parts, body) = response.into_parts();
        Stored {
            status: parts.status,
            headers: parts.headers,
            body: to_bytes(body, usize::MAX).await.unwrap(),
        }
    }

    async fn assert_same_as_executed(schema: impl Executor, body: &str) {
        let service = GraphQL::new(schema);
        let execute = |request| async { service.clone().oneshot(request).await.unwrap() };
        let executed = stored(execute(request(body)).await).await;
        assert!(executed.status == StatusCode::OK);
        assert!(!String::from_utf8_lossy(&executed.body).contains("\"errors\""));

        let cache = ResponseCache::new(NEVER);
        for _ in 0..3 {
            let response = stored(cache.respond(request(body), execute).await).await;
            assert!(response == executed, "{body}");
        }
        assert_eq!(
            cache.stats(),
            r#"{"requests":3,"hits":1,"mismatches":0,"stored":1}"#
        );
    }

    #[tokio::test]
    async fn a_hit_equals_a_real_execution_of_every_subgraph() {
        let entities = |typename: &str, key: &str, fields: &str| {
            format!(
                r#"{{"query":"query($r:[_Any!]!){{_entities(representations:$r){{...on {typename}{{{fields}}}}}}}","variables":{{"r":[{{"__typename":"{typename}",{key}}}]}}}}"#
            )
        };
        assert_same_as_executed(
            accounts::get_subgraph(),
            r#"{"query":"{users{id username name}}"}"#,
        )
        .await;
        assert_same_as_executed(
            products::get_subgraph(),
            r#"{"query":"{topProducts{upc name price weight}}"}"#,
        )
        .await;
        assert_same_as_executed(
            reviews::get_subgraph(),
            &entities("User", r#""id":"1""#, "reviews{id body product{upc}}"),
        )
        .await;
        assert_same_as_executed(
            inventory::get_subgraph(),
            &entities("Product", r#""upc":"1""#, "inStock"),
        )
        .await;
    }

    #[tokio::test]
    async fn never_stores_a_response_that_changes() {
        let cache = ResponseCache::new(NEVER);
        for n in 0..5 {
            let execute = |_| async move { n.to_string().into_response() };
            let response = stored(cache.respond(request("same"), execute).await).await;
            assert_eq!(response.body, n.to_string());
        }
        assert_eq!(
            cache.stats(),
            r#"{"requests":5,"hits":0,"mismatches":1,"stored":1}"#
        );
    }

    #[tokio::test]
    async fn keeps_comparing_and_stops_serving_a_wrong_response() {
        let cache = ResponseCache::new(4);
        let mut bodies = Vec::new();
        for n in 0..6 {
            let execute = |_| async move { if n < 3 { "old" } else { "new" }.into_response() };
            bodies.push(
                stored(cache.respond(request("same"), execute).await)
                    .await
                    .body,
            );
        }
        // Executed twice, one hit, and then every 4th request is a comparison.
        assert_eq!(bodies, ["old", "old", "old", "new", "new", "new"]);
        assert_eq!(
            cache.stats(),
            r#"{"requests":6,"hits":1,"mismatches":1,"stored":1}"#
        );
    }

    #[tokio::test]
    async fn different_requests_do_not_share_a_response() {
        let cache = ResponseCache::new(NEVER);
        for _ in 0..3 {
            for (path, accept, body) in [
                ("/a", "application/json", "1"),
                ("/b", "application/json", "1"),
                ("/a", "multipart/mixed", "1"),
                ("/a", "application/json", "2"),
            ] {
                let id = format!("{path} {accept} {body}");
                let request = Request::post(path)
                    .header(header::ACCEPT, accept)
                    .body(Body::from(body))
                    .unwrap();
                let execute = |_| {
                    let id = id.clone();
                    async move { id.into_response() }
                };
                let response = stored(cache.respond(request, execute).await).await;
                assert_eq!(response.body, id);
            }
        }
        assert_eq!(
            cache.stats(),
            r#"{"requests":12,"hits":4,"mismatches":0,"stored":4}"#
        );
    }
}
