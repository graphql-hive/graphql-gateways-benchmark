import http from "k6/http";
import encoding from "k6/encoding";
import { check } from "k6";
import { Counter, Rate } from "k6/metrics";
import { textSummary } from "https://jslib.k6.io/k6-summary/0.0.1/index.js";
import { expectedResponse } from "./k6-response.js";

const endpoint = __ENV.GATEWAY_ENDPOINT || "http://0.0.0.0:4000/graphql";
const mode = __ENV.MODE || "constant";
const seconds = parseInt(__ENV.MEASURE_SECONDS || "60");
const rate = parseInt(__ENV.BENCH_RATE || "50");

// Every virtual user sends its next request when the previous one is answered,
// except in `rate`: there, k6 sends requests at a fixed pace, and the users
// only limit how many can wait for an answer at the same time.
const defaultVus = {
  constant: 50,
  rate: 500,
  // Most of the users wait for the subgraphs, so it takes more of them to keep
  // the gateway busy.
  delay: 100,
  stress: 500,
};
if (!defaultVus[mode]) {
  throw new Error(`Unknown MODE: ${mode}`);
}
const vus = parseInt(__ENV.BENCH_VUS || defaultVus[mode]);

const successRate = new Rate("success_rate");
// An overloaded gateway can leave users waiting for the whole run. k6 doesn't
// count requests that never finished, so without these nobody would notice.
const usersStarted = new Counter("users_started");
const usersAnswered = new Counter("users_answered");

// A few failed responses per VU are logged as "ERRSAMPLE|<json>" lines, which
// test.sh collects into error_responses.jsonl.
const maxErrorSamplesPerVU = 5;
const maxErrorBodyLength = 1024;
let errorSamples = 0;

const constantUsers = {
  executor: "constant-vus",
  vus,
  duration: `${seconds}s`,
};

const scenarios = {
  constant: constantUsers,
  delay: constantUsers,
  rate: {
    executor: "constant-arrival-rate",
    rate,
    timeUnit: "1s",
    duration: `${seconds}s`,
    preAllocatedVUs: Math.min(50, vus),
    maxVUs: vus,
  },
  // 60 seconds: 10 to reach 50 users, 40 to reach all of them, 10 to go back.
  stress: {
    executor: "ramping-vus",
    startVUs: 0,
    stages: [
      { duration: `${Math.round((seconds * 1000) / 6)}ms`, target: 50 },
      { duration: `${Math.round((seconds * 4000) / 6)}ms`, target: vus },
      { duration: `${Math.round((seconds * 1000) / 6)}ms`, target: 50 },
    ],
    gracefulRampDown: "1s",
    gracefulStop: "0s",
  },
};

export const options = {
  scenarios: { [mode]: scenarios[mode] },
  summaryTrendStats: [
    "avg",
    "min",
    "med",
    "max",
    "p(90)",
    "p(95)",
    "p(99)",
    "p(99.9)",
  ],
};

let answered = false;

export default function () {
  if (__ITER === 0) {
    usersStarted.add(1);
  }
  const res = makeGraphQLRequest();
  if (!answered && res.status !== 0) {
    answered = true;
    usersAnswered.add(1);
  }
}

// The toolkit and the report read the settings of the run from the summary.
export function handleSummary(data) {
  return handleBenchmarkSummary(data, {
    mode,
    vus,
    seconds,
    rate: mode === "rate" ? rate : null,
    subgraph_delay_ms: parseInt(__ENV.SUBGRAPH_DELAY_MS || "0"),
  });
}

let requestId = 0;

// Looking into every response (~87 KB) would make k6 the bottleneck. Instead,
// its status and size are checked, and it is only read if this VU has not seen
// a correct response of that size yet, or if it is the VU's turn for a sample.
// A wrong response has another size, so in practice every one of them is read.
const readEvery = 500;
const correctSizes = new Set();
let responses = 0;

const graphqlRequest = {
  payload: JSON.stringify({
    query: `fragment User on User {
      id
      username
      name
    }

    fragment Review on Review {
      id
      body
    }

    fragment Product on Product {
      inStock
      name
      price
      shippingEstimate
      upc
      weight
    }

    query TestQuery {
      users {
        ...User
        reviews {
          ...Review
          product {
            ...Product
            reviews {
              ...Review
              author {
                ...User
                reviews {
                  ...Review
                  product {
                    ...Product
                  }
                }
              }
            }
          }
        }
      }
      topProducts {
        ...Product
        reviews {
          ...Review
          author {
            ...User
            reviews {
              ...Review
              product {
                ...Product
              }
            }
          }
        }
      }
    }`,
  }),
  params: {
    headers: {
      "Content-Type": "application/json",
    },
    // An ArrayBuffer. Turning every response into a string is expensive.
    responseType: "binary",
  },
};

function handleBenchmarkSummary(data, additionalContext = {}) {
  const out = {
    stdout: textSummary(data, { indent: " ", enableColors: true }),
  };

  if (__ENV.SUMMARY_PATH) {
    out[`${__ENV.SUMMARY_PATH}/k6_summary.json`] = JSON.stringify(
      Object.assign(data, additionalContext)
    );
    out[`${__ENV.SUMMARY_PATH}/k6_summary.txt`] = textSummary(data, {
      indent: " ",
      enableColors: false,
    });
  }

  return out;
}

function sendGraphQLRequest() {
  graphqlRequest.params.headers.Authorization = `Bearer ${__VU}-${requestId++}`;
  const res = http.post(endpoint, graphqlRequest.payload, graphqlRequest.params);

  return res;
}

function readBody(res) {
  return res.body
    ? encoding.b64decode(encoding.b64encode(res.body), "std", "s")
    : "";
}

function makeGraphQLRequest() {
  const res = sendGraphQLRequest();
  const size = res.body ? res.body.byteLength : 0;
  responses++;

  let ok = check(res, {
    "response code was 200": (res) => res.status == 200,
  });

  let body = null;
  if (!ok || !correctSizes.has(size) || responses % readEvery === 0) {
    body = readBody(res);
    const bodyIsCorrect = checkBody(body);
    ok = ok && bodyIsCorrect;
    if (ok) {
      correctSizes.add(size);
    } else {
      correctSizes.delete(size);
    }
  }

  successRate.add(ok);

  if (!ok && errorSamples < maxErrorSamplesPerVU) {
    errorSamples++;
    console.log(
      "ERRSAMPLE|" +
        JSON.stringify({
          vu: __VU,
          iteration: __ITER,
          status: res.status,
          error: res.error,
          body: body.slice(0, maxErrorBodyLength),
        })
    );
  }

  return res;
}

function checkBody(body) {
  return check(body, {
    "no graphql errors": (body) => !body.includes(`"errors"`),
    "valid response structure": (body) => {
      try {
        return matches(JSON.parse(body), expectedResponse());
      } catch {
        // No body, or not JSON. Throwing here would skip successRate.
        return false;
      }
    },
  });
}

// Whether `actual` has everything that is in `expected`.
function matches(actual, expected) {
  if (typeof expected !== "object") {
    return actual === expected;
  }
  if (actual == null) {
    return false;
  }
  // A loop, because k6 needs much more memory for nested `every()` calls.
  for (const key in expected) {
    if (!matches(actual[key], expected[key])) {
      return false;
    }
  }
  return true;
}
