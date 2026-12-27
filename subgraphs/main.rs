use async_graphql_axum::GraphQL;
use axum::{
    extract::{Query, Request},
    http::{header, StatusCode},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::post_service,
    Router,
};
use std::{
    collections::HashMap,
    env::var,
    sync::{
        atomic::{AtomicBool, AtomicU64, Ordering},
        LazyLock, Mutex, OnceLock,
    },
    time::Instant,
};
use tokio::net::TcpListener;

use cache::ResponseCache;

mod accounts;
mod cache;
mod ecommerce;
mod inventory;
mod products;
mod reviews;

extern crate lazy_static;

/// One subgraph request seen while tracing, in microseconds since the trace
/// started.
struct Fetch {
    path: String,
    start: u128,
    end: u128,
}

// Fetch tracing, used by the planning benchmark to look at the shape of the
// query plan a gateway executes: `POST /_trace/start?delay_ms=<n>` starts
// recording every subgraph request (delaying each by `delay_ms`, so requests
// that wait on one another are clearly separated in time) and
// `POST /_trace/stop` returns what was recorded.
static TRACING: AtomicBool = AtomicBool::new(false);
static TRACE_DELAY_MS: AtomicU64 = AtomicU64::new(0);
static TRACE: Mutex<Option<(Instant, Vec<Fetch>)>> = Mutex::new(None);
static SUBGRAPH_DELAY_MS: OnceLock<u64> = OnceLock::new();

/// On with `SUBGRAPH_CACHE=1`. test.sh sets it for the throughput tests only:
/// the planning tests compare requests that repeat with requests that never do,
/// so there it would make the repeated ones look faster.
/// `SUBGRAPH_CACHE_VERIFY_EVERY=1` executes and compares every request.
static CACHE: LazyLock<Option<ResponseCache>> = LazyLock::new(|| {
    let verify_every = var("SUBGRAPH_CACHE_VERIFY_EVERY")
        .ok()
        .and_then(|n| n.parse().ok())
        .unwrap_or(10_000);
    (var("SUBGRAPH_CACHE").as_deref() == Ok("1")).then(|| ResponseCache::new(verify_every))
});

async fn cache_reset() -> &'static str {
    if let Some(cache) = &*CACHE {
        cache.reset_stats();
    }
    "OK"
}

async fn cache_stats() -> ([(header::HeaderName, &'static str); 1], String) {
    let stats = CACHE.as_ref().map(ResponseCache::stats);
    (
        [(header::CONTENT_TYPE, "application/json")],
        stats.unwrap_or("null".to_string()),
    )
}

async fn execute_or_reuse(req: Request, next: Next) -> Response {
    match &*CACHE {
        Some(cache) if req.method() == axum::http::Method::POST => {
            cache.respond(req, |req| next.run(req)).await
        }
        _ => next.run(req).await,
    }
}

async fn trace_start(Query(params): Query<HashMap<String, String>>) -> &'static str {
    let delay_ms = params
        .get("delay_ms")
        .and_then(|d| d.parse().ok())
        .unwrap_or(0);
    *TRACE.lock().unwrap() = Some((Instant::now(), Vec::new()));
    TRACE_DELAY_MS.store(delay_ms, Ordering::SeqCst);
    TRACING.store(true, Ordering::SeqCst);
    "OK"
}

async fn trace_stop() -> ([(header::HeaderName, &'static str); 1], String) {
    TRACING.store(false, Ordering::SeqCst);
    TRACE_DELAY_MS.store(0, Ordering::SeqCst);
    let fetches = TRACE
        .lock()
        .unwrap()
        .take()
        .map(|(_, fetches)| fetches)
        .unwrap_or_default();
    let items: Vec<String> = fetches
        .iter()
        .map(|f| {
            // Paths are route names (`/ecommerce/<subgraph>`), nothing to escape.
            format!(
                r#"{{"subgraph":"{}","start":{},"end":{}}}"#,
                f.path.trim_start_matches('/'),
                f.start,
                f.end
            )
        })
        .collect();
    (
        [(header::CONTENT_TYPE, "application/json")],
        format!("[{}]", items.join(",")),
    )
}

async fn delay_middleware(req: Request, next: Next) -> Response {
    if req.method() == axum::http::Method::POST
        && !req
            .headers()
            .get(header::AUTHORIZATION)
            .is_some_and(|value| !value.as_bytes().is_empty())
    {
        return (StatusCode::UNAUTHORIZED, "missing Authorization header").into_response();
    }

    let delay_ms = *SUBGRAPH_DELAY_MS.get_or_init(|| {
        std::env::var("SUBGRAPH_DELAY_MS")
            .ok()
            .and_then(|s| s.parse().ok())
            .unwrap_or(0)
    });

    if delay_ms != 0 {
        tokio::time::sleep(tokio::time::Duration::from_millis(delay_ms)).await;
    }

    // Health checks are GET requests; only subgraph fetches are traced.
    if !TRACING.load(Ordering::Relaxed) || req.method() != axum::http::Method::POST {
        return execute_or_reuse(req, next).await;
    }

    let received = Instant::now();
    let path = req.uri().path().to_string();
    let trace_delay_ms = TRACE_DELAY_MS.load(Ordering::Relaxed);
    if trace_delay_ms != 0 {
        tokio::time::sleep(tokio::time::Duration::from_millis(trace_delay_ms)).await;
    }
    let response = execute_or_reuse(req, next).await;
    let finished = Instant::now();

    if let Some((started, fetches)) = TRACE.lock().unwrap().as_mut() {
        fetches.push(Fetch {
            path,
            start: received.saturating_duration_since(*started).as_micros(),
            end: finished.saturating_duration_since(*started).as_micros(),
        });
    }
    response
}

#[tokio::main]
async fn main() {
    let host = var("HOST").unwrap_or("0.0.0.0".to_owned());
    let port = var("PORT").unwrap_or("4200".to_owned());

    let mut app = Router::new()
        .route(
            "/accounts",
            post_service(GraphQL::new(accounts::get_subgraph())),
        )
        .route(
            "/inventory",
            post_service(GraphQL::new(inventory::get_subgraph())),
        )
        .route(
            "/products",
            post_service(GraphQL::new(products::get_subgraph())),
        )
        .route(
            "/reviews",
            post_service(GraphQL::new(reviews::get_subgraph())),
        )
        .route("/health", axum::routing::get(|| async { "OK" }));

    // Generated subgraphs of the large supergraph (`planning-large` benchmark).
    let ecommerce = ecommerce::get_subgraphs();
    println!("Serving {} subgraphs under /ecommerce", ecommerce.len());
    for (name, schema) in ecommerce {
        app = app.route(
            &format!("/ecommerce/{}", name),
            post_service(GraphQL::new(schema)),
        );
    }

    let app = app
        .route_layer(middleware::from_fn(delay_middleware))
        .route("/_trace/start", axum::routing::post(trace_start))
        .route("/_trace/stop", axum::routing::post(trace_stop))
        .route("/_cache/reset", axum::routing::post(cache_reset))
        .route("/_cache/stats", axum::routing::get(cache_stats));

    if CACHE.is_some() {
        println!("Answering repeated requests from memory");
    }

    println!("Starting server on http://localhost:4200");

    axum::serve(
        TcpListener::bind(&format!("{}:{}", host, port))
            .await
            .unwrap(),
        app,
    )
    .await
    .unwrap();
}
