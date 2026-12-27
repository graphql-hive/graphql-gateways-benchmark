import http from "k6/http";
import encoding from "k6/encoding";
import { check } from "k6";
import { Rate } from "k6/metrics";
import { textSummary } from "https://jslib.k6.io/k6-summary/0.0.1/index.js";

const endpoint = __ENV.GATEWAY_ENDPOINT || "http://0.0.0.0:4000/graphql";
const mode = __ENV.MODE || "constant";
const isConstant = mode === "constant";
const vus = __ENV.BENCH_VUS ? parseInt(__ENV.BENCH_VUS) : isConstant ? 50 : 500;
const duration = __ENV.BENCH_OVER_TIME || "60s";

const successRate = new Rate("success_rate");

// A few failed responses per VU are logged as "ERRSAMPLE|<json>" lines, which
// test.sh collects into error_responses.jsonl.
const maxErrorSamplesPerVU = 5;
const maxErrorBodyLength = 1024;
let errorSamples = 0;

const summaryTrendStats = [
  "avg",
  "min",
  "med",
  "max",
  "p(90)",
  "p(95)",
  "p(99.9)",
];

export const options = isConstant
  ? {
      duration,
      vus,
      summaryTrendStats,
    }
  : {
      scenarios: {
        stress: {
          executor: "ramping-vus",
          startVUs: 0,
          stages: [
            { duration: "10s", target: 50 },
            { duration: "40s", target: vus },
            { duration: "10s", target: 50 },
          ],
          gracefulRampDown: "1s",
          gracefulStop: "0s",
        },
      },
      summaryTrendStats,
    };

export function setup() {
  for (let i = 0; i < vus * 2; i++) {
    sendGraphQLRequest();
  }
}

export default function () {
  makeGraphQLRequest();
}

export function handleSummary(data) {
  return handleBenchmarkSummary(data, { vus, duration });
}

let printIdentifiersMap = {};
let requestId = 0;

// Looking into every response (~87 KB) would make k6 the bottleneck. Instead,
// its status and size are checked, and it is only read if this VU has not seen
// a correct response of that size yet, or if it is the VU's turn for a sample.
// A wrong response has another size, so in practice every one of them is read.
const readEvery = 500;
const correctSizes = new Set();
let responses = 0;

function printOnce(identifier, ...args) {
  if (printIdentifiersMap[identifier]) {
    return;
  }

  console.log(...args);
  printIdentifiersMap[identifier] = true;
}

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
  graphqlRequest.params.headers.Authorization = `Bearer ${__VU || "setup"}-${requestId++}`;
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
}

function checkBody(body) {
  return check(body, {
    "no graphql errors": (body) => {
      const hasErrors = body.includes(`"errors"`);
      if (hasErrors && __ENV.PRINT_ONCE) {
        printOnce(
          "graphql_errors",
          `‼️ Got GraphQL errors, here's a sample:`,
          body
        );
      }

      return !hasErrors;
    },
    "valid response structure": (body) => {
      let json;
      try {
        json = JSON.parse(body);
      } catch {
        // No body, or not JSON. Throwing here would skip successRate.
        return false;
      }

      const isValid = checkResponseStructure(json);

      if (!isValid && __ENV.PRINT_ONCE) {
        printOnce(
          "response_strcuture",
          `‼️ Got invalid structure, here's a sample:`,
          body
        );
      }

      return isValid;
    },
  });
}

function checkResponseStructure(x) {
  function checkRecursive(obj, structure) {
    if (obj == null) {
      return false;
    }
    for (var key in structure) {
      if (
        !obj.hasOwnProperty(key) ||
        typeof obj[key] !== typeof structure[key]
      ) {
        return false;
      }
      if (typeof structure[key] === "object" && structure[key] !== null) {
        if (!checkRecursive(obj[key], structure[key])) {
          return false;
        }
      }
    }
    return true;
  }

  const expectedStructure = {
    data: {
      users: [
        {
          id: "1",
          username: "urigo",
          name: "Uri Goldshtein",
          reviews: [
            {
              id: "1",
              body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
              product: {
                inStock: true,
                name: "Table",
                price: 899,
                shippingEstimate: null,
                upc: "1",
                weight: 100,
                reviews: [
                  {
                    id: "1",
                    body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                  {
                    id: "2",
                    body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                  {
                    id: "3",
                    body: "sed quia consequuntur magni dolores eos qui ratione voluptatem sequi nesciunt. Neque porro quisquam est, qui dolorem ipsum quia dolor sit amet, consectetur, adipisci velit, sed quia non numquam eius modi tempora incidunt ut labore et dolore magnam aliquam quaerat voluptatem.",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                  {
                    id: "4",
                    body: "Ut enim ad minima veniam, quis nostrum exercitationem ullam corporis suscipit laboriosam, nisi ut aliquid ex ea commodi consequatur? Quis autem",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                ],
              },
            },
            {
              id: "2",
              body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
              product: {
                inStock: true,
                name: "Table",
                price: 899,
                shippingEstimate: null,
                upc: "1",
                weight: 100,
                reviews: [
                  {
                    id: "1",
                    body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                  {
                    id: "2",
                    body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                  {
                    id: "3",
                    body: "sed quia consequuntur magni dolores eos qui ratione voluptatem sequi nesciunt. Neque porro quisquam est, qui dolorem ipsum quia dolor sit amet, consectetur, adipisci velit, sed quia non numquam eius modi tempora incidunt ut labore et dolore magnam aliquam quaerat voluptatem.",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                  {
                    id: "4",
                    body: "Ut enim ad minima veniam, quis nostrum exercitationem ullam corporis suscipit laboriosam, nisi ut aliquid ex ea commodi consequatur? Quis autem",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                ],
              },
            },
          ],
        },
        {
          id: "2",
          username: "dotansimha",
          name: "Dotan Simha",
          reviews: [
            {
              id: "1",
              body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
              product: {
                inStock: true,
                name: "Table",
                price: 899,
                shippingEstimate: null,
                upc: "1",
                weight: 100,
                reviews: [
                  {
                    id: "1",
                    body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                  {
                    id: "2",
                    body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                  {
                    id: "3",
                    body: "sed quia consequuntur magni dolores eos qui ratione voluptatem sequi nesciunt. Neque porro quisquam est, qui dolorem ipsum quia dolor sit amet, consectetur, adipisci velit, sed quia non numquam eius modi tempora incidunt ut labore et dolore magnam aliquam quaerat voluptatem.",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                  {
                    id: "4",
                    body: "Ut enim ad minima veniam, quis nostrum exercitationem ullam corporis suscipit laboriosam, nisi ut aliquid ex ea commodi consequatur? Quis autem",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                ],
              },
            },
            {
              id: "2",
              body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
              product: {
                inStock: true,
                name: "Table",
                price: 899,
                shippingEstimate: null,
                upc: "1",
                weight: 100,
                reviews: [
                  {
                    id: "1",
                    body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                  {
                    id: "2",
                    body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                  {
                    id: "3",
                    body: "sed quia consequuntur magni dolores eos qui ratione voluptatem sequi nesciunt. Neque porro quisquam est, qui dolorem ipsum quia dolor sit amet, consectetur, adipisci velit, sed quia non numquam eius modi tempora incidunt ut labore et dolore magnam aliquam quaerat voluptatem.",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                  {
                    id: "4",
                    body: "Ut enim ad minima veniam, quis nostrum exercitationem ullam corporis suscipit laboriosam, nisi ut aliquid ex ea commodi consequatur? Quis autem",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                ],
              },
            },
          ],
        },
        {
          id: "3",
          username: "kamilkisiela",
          name: "Kamil Kisiela",
          reviews: [
            {
              id: "1",
              body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
              product: {
                inStock: true,
                name: "Table",
                price: 899,
                shippingEstimate: null,
                upc: "1",
                weight: 100,
                reviews: [
                  {
                    id: "1",
                    body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                  {
                    id: "2",
                    body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                  {
                    id: "3",
                    body: "sed quia consequuntur magni dolores eos qui ratione voluptatem sequi nesciunt. Neque porro quisquam est, qui dolorem ipsum quia dolor sit amet, consectetur, adipisci velit, sed quia non numquam eius modi tempora incidunt ut labore et dolore magnam aliquam quaerat voluptatem.",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                  {
                    id: "4",
                    body: "Ut enim ad minima veniam, quis nostrum exercitationem ullam corporis suscipit laboriosam, nisi ut aliquid ex ea commodi consequatur? Quis autem",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                ],
              },
            },
            {
              id: "2",
              body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
              product: {
                inStock: true,
                name: "Table",
                price: 899,
                shippingEstimate: null,
                upc: "1",
                weight: 100,
                reviews: [
                  {
                    id: "1",
                    body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                  {
                    id: "2",
                    body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                  {
                    id: "3",
                    body: "sed quia consequuntur magni dolores eos qui ratione voluptatem sequi nesciunt. Neque porro quisquam est, qui dolorem ipsum quia dolor sit amet, consectetur, adipisci velit, sed quia non numquam eius modi tempora incidunt ut labore et dolore magnam aliquam quaerat voluptatem.",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                  {
                    id: "4",
                    body: "Ut enim ad minima veniam, quis nostrum exercitationem ullam corporis suscipit laboriosam, nisi ut aliquid ex ea commodi consequatur? Quis autem",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                ],
              },
            },
          ],
        },
        {
          id: "4",
          username: "ardatan",
          name: "Arda Tanrikulu",
          reviews: [
            {
              id: "1",
              body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
              product: {
                inStock: true,
                name: "Table",
                price: 899,
                shippingEstimate: null,
                upc: "1",
                weight: 100,
                reviews: [
                  {
                    id: "1",
                    body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                  {
                    id: "2",
                    body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                  {
                    id: "3",
                    body: "sed quia consequuntur magni dolores eos qui ratione voluptatem sequi nesciunt. Neque porro quisquam est, qui dolorem ipsum quia dolor sit amet, consectetur, adipisci velit, sed quia non numquam eius modi tempora incidunt ut labore et dolore magnam aliquam quaerat voluptatem.",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                  {
                    id: "4",
                    body: "Ut enim ad minima veniam, quis nostrum exercitationem ullam corporis suscipit laboriosam, nisi ut aliquid ex ea commodi consequatur? Quis autem",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                ],
              },
            },
            {
              id: "2",
              body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
              product: {
                inStock: true,
                name: "Table",
                price: 899,
                shippingEstimate: null,
                upc: "1",
                weight: 100,
                reviews: [
                  {
                    id: "1",
                    body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                  {
                    id: "2",
                    body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                  {
                    id: "3",
                    body: "sed quia consequuntur magni dolores eos qui ratione voluptatem sequi nesciunt. Neque porro quisquam est, qui dolorem ipsum quia dolor sit amet, consectetur, adipisci velit, sed quia non numquam eius modi tempora incidunt ut labore et dolore magnam aliquam quaerat voluptatem.",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                  {
                    id: "4",
                    body: "Ut enim ad minima veniam, quis nostrum exercitationem ullam corporis suscipit laboriosam, nisi ut aliquid ex ea commodi consequatur? Quis autem",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                ],
              },
            },
          ],
        },
        {
          id: "5",
          username: "gilgardosh",
          name: "Gil Gardosh",
          reviews: [
            {
              id: "1",
              body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
              product: {
                inStock: true,
                name: "Table",
                price: 899,
                shippingEstimate: null,
                upc: "1",
                weight: 100,
                reviews: [
                  {
                    id: "1",
                    body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                  {
                    id: "2",
                    body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                  {
                    id: "3",
                    body: "sed quia consequuntur magni dolores eos qui ratione voluptatem sequi nesciunt. Neque porro quisquam est, qui dolorem ipsum quia dolor sit amet, consectetur, adipisci velit, sed quia non numquam eius modi tempora incidunt ut labore et dolore magnam aliquam quaerat voluptatem.",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                  {
                    id: "4",
                    body: "Ut enim ad minima veniam, quis nostrum exercitationem ullam corporis suscipit laboriosam, nisi ut aliquid ex ea commodi consequatur? Quis autem",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                ],
              },
            },
            {
              id: "2",
              body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
              product: {
                inStock: true,
                name: "Table",
                price: 899,
                shippingEstimate: null,
                upc: "1",
                weight: 100,
                reviews: [
                  {
                    id: "1",
                    body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                  {
                    id: "2",
                    body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                  {
                    id: "3",
                    body: "sed quia consequuntur magni dolores eos qui ratione voluptatem sequi nesciunt. Neque porro quisquam est, qui dolorem ipsum quia dolor sit amet, consectetur, adipisci velit, sed quia non numquam eius modi tempora incidunt ut labore et dolore magnam aliquam quaerat voluptatem.",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                  {
                    id: "4",
                    body: "Ut enim ad minima veniam, quis nostrum exercitationem ullam corporis suscipit laboriosam, nisi ut aliquid ex ea commodi consequatur? Quis autem",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                ],
              },
            },
          ],
        },
        {
          id: "6",
          username: "laurin",
          name: "Laurin Quast",
          reviews: [
            {
              id: "1",
              body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
              product: {
                inStock: true,
                name: "Table",
                price: 899,
                shippingEstimate: null,
                upc: "1",
                weight: 100,
                reviews: [
                  {
                    id: "1",
                    body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                  {
                    id: "2",
                    body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                  {
                    id: "3",
                    body: "sed quia consequuntur magni dolores eos qui ratione voluptatem sequi nesciunt. Neque porro quisquam est, qui dolorem ipsum quia dolor sit amet, consectetur, adipisci velit, sed quia non numquam eius modi tempora incidunt ut labore et dolore magnam aliquam quaerat voluptatem.",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                  {
                    id: "4",
                    body: "Ut enim ad minima veniam, quis nostrum exercitationem ullam corporis suscipit laboriosam, nisi ut aliquid ex ea commodi consequatur? Quis autem",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                ],
              },
            },
            {
              id: "2",
              body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
              product: {
                inStock: true,
                name: "Table",
                price: 899,
                shippingEstimate: null,
                upc: "1",
                weight: 100,
                reviews: [
                  {
                    id: "1",
                    body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                  {
                    id: "2",
                    body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                  {
                    id: "3",
                    body: "sed quia consequuntur magni dolores eos qui ratione voluptatem sequi nesciunt. Neque porro quisquam est, qui dolorem ipsum quia dolor sit amet, consectetur, adipisci velit, sed quia non numquam eius modi tempora incidunt ut labore et dolore magnam aliquam quaerat voluptatem.",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                  {
                    id: "4",
                    body: "Ut enim ad minima veniam, quis nostrum exercitationem ullam corporis suscipit laboriosam, nisi ut aliquid ex ea commodi consequatur? Quis autem",
                    author: {
                      id: "1",
                      username: "urigo",
                      name: "Uri Goldshtein",
                      reviews: [
                        {
                          id: "1",
                          body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                        {
                          id: "2",
                          body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                          product: {
                            inStock: true,
                            name: "Table",
                            price: 899,
                            shippingEstimate: null,
                            upc: "1",
                            weight: 100,
                          },
                        },
                      ],
                    },
                  },
                ],
              },
            },
          ],
        },
      ],
      topProducts: [
        {
          inStock: true,
          name: "Table",
          price: 899,
          shippingEstimate: null,
          upc: "1",
          weight: 100,
          reviews: [
            {
              id: "1",
              body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
              author: {
                id: "1",
                username: "urigo",
                name: "Uri Goldshtein",
                reviews: [
                  {
                    id: "1",
                    body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                    product: {
                      inStock: true,
                      name: "Table",
                      price: 899,
                      shippingEstimate: null,
                      upc: "1",
                      weight: 100,
                    },
                  },
                  {
                    id: "2",
                    body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                    product: {
                      inStock: true,
                      name: "Table",
                      price: 899,
                      shippingEstimate: null,
                      upc: "1",
                      weight: 100,
                    },
                  },
                ],
              },
            },
            {
              id: "2",
              body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
              author: {
                id: "1",
                username: "urigo",
                name: "Uri Goldshtein",
                reviews: [
                  {
                    id: "1",
                    body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                    product: {
                      inStock: true,
                      name: "Table",
                      price: 899,
                      shippingEstimate: null,
                      upc: "1",
                      weight: 100,
                    },
                  },
                  {
                    id: "2",
                    body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                    product: {
                      inStock: true,
                      name: "Table",
                      price: 899,
                      shippingEstimate: null,
                      upc: "1",
                      weight: 100,
                    },
                  },
                ],
              },
            },
            {
              id: "3",
              body: "sed quia consequuntur magni dolores eos qui ratione voluptatem sequi nesciunt. Neque porro quisquam est, qui dolorem ipsum quia dolor sit amet, consectetur, adipisci velit, sed quia non numquam eius modi tempora incidunt ut labore et dolore magnam aliquam quaerat voluptatem.",
              author: {
                id: "1",
                username: "urigo",
                name: "Uri Goldshtein",
                reviews: [
                  {
                    id: "1",
                    body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                    product: {
                      inStock: true,
                      name: "Table",
                      price: 899,
                      shippingEstimate: null,
                      upc: "1",
                      weight: 100,
                    },
                  },
                  {
                    id: "2",
                    body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                    product: {
                      inStock: true,
                      name: "Table",
                      price: 899,
                      shippingEstimate: null,
                      upc: "1",
                      weight: 100,
                    },
                  },
                ],
              },
            },
            {
              id: "4",
              body: "Ut enim ad minima veniam, quis nostrum exercitationem ullam corporis suscipit laboriosam, nisi ut aliquid ex ea commodi consequatur? Quis autem",
              author: {
                id: "1",
                username: "urigo",
                name: "Uri Goldshtein",
                reviews: [
                  {
                    id: "1",
                    body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                    product: {
                      inStock: true,
                      name: "Table",
                      price: 899,
                      shippingEstimate: null,
                      upc: "1",
                      weight: 100,
                    },
                  },
                  {
                    id: "2",
                    body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                    product: {
                      inStock: true,
                      name: "Table",
                      price: 899,
                      shippingEstimate: null,
                      upc: "1",
                      weight: 100,
                    },
                  },
                ],
              },
            },
          ],
        },
        {
          inStock: false,
          name: "Couch",
          price: 1299,
          shippingEstimate: null,
          upc: "2",
          weight: 1000,
          reviews: [
            {
              id: "5",
              body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
              author: {
                id: "1",
                username: "urigo",
                name: "Uri Goldshtein",
                reviews: [
                  {
                    id: "1",
                    body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                    product: {
                      inStock: true,
                      name: "Table",
                      price: 899,
                      shippingEstimate: null,
                      upc: "1",
                      weight: 100,
                    },
                  },
                  {
                    id: "2",
                    body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                    product: {
                      inStock: true,
                      name: "Table",
                      price: 899,
                      shippingEstimate: null,
                      upc: "1",
                      weight: 100,
                    },
                  },
                ],
              },
            },
            {
              id: "6",
              body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
              author: {
                id: "1",
                username: "urigo",
                name: "Uri Goldshtein",
                reviews: [
                  {
                    id: "1",
                    body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                    product: {
                      inStock: true,
                      name: "Table",
                      price: 899,
                      shippingEstimate: null,
                      upc: "1",
                      weight: 100,
                    },
                  },
                  {
                    id: "2",
                    body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                    product: {
                      inStock: true,
                      name: "Table",
                      price: 899,
                      shippingEstimate: null,
                      upc: "1",
                      weight: 100,
                    },
                  },
                ],
              },
            },
            {
              id: "7",
              body: "sed quia consequuntur magni dolores eos qui ratione voluptatem sequi nesciunt. Neque porro quisquam est, qui dolorem ipsum quia dolor sit amet, consectetur, adipisci velit, sed quia non numquam eius modi tempora incidunt ut labore et dolore magnam aliquam quaerat voluptatem.",
              author: {
                id: "1",
                username: "urigo",
                name: "Uri Goldshtein",
                reviews: [
                  {
                    id: "1",
                    body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                    product: {
                      inStock: true,
                      name: "Table",
                      price: 899,
                      shippingEstimate: null,
                      upc: "1",
                      weight: 100,
                    },
                  },
                  {
                    id: "2",
                    body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                    product: {
                      inStock: true,
                      name: "Table",
                      price: 899,
                      shippingEstimate: null,
                      upc: "1",
                      weight: 100,
                    },
                  },
                ],
              },
            },
            {
              id: "8",
              body: "Ut enim ad minima veniam, quis nostrum exercitationem ullam corporis suscipit laboriosam, nisi ut aliquid ex ea commodi consequatur? Quis autem",
              author: {
                id: "1",
                username: "urigo",
                name: "Uri Goldshtein",
                reviews: [
                  {
                    id: "1",
                    body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                    product: {
                      inStock: true,
                      name: "Table",
                      price: 899,
                      shippingEstimate: null,
                      upc: "1",
                      weight: 100,
                    },
                  },
                  {
                    id: "2",
                    body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                    product: {
                      inStock: true,
                      name: "Table",
                      price: 899,
                      shippingEstimate: null,
                      upc: "1",
                      weight: 100,
                    },
                  },
                ],
              },
            },
          ],
        },
        {
          inStock: false,
          name: "Glass",
          price: 15,
          shippingEstimate: null,
          upc: "3",
          weight: 20,
          reviews: [
            {
              id: "9",
              body: "Ut enim ad minima veniam, quis nostrum exercitationem ullam corporis suscipit laboriosam, nisi ut aliquid ex ea commodi consequatur? Quis autem",
              author: {
                id: "1",
                username: "urigo",
                name: "Uri Goldshtein",
                reviews: [
                  {
                    id: "1",
                    body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                    product: {
                      inStock: true,
                      name: "Table",
                      price: 899,
                      shippingEstimate: null,
                      upc: "1",
                      weight: 100,
                    },
                  },
                  {
                    id: "2",
                    body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                    product: {
                      inStock: true,
                      name: "Table",
                      price: 899,
                      shippingEstimate: null,
                      upc: "1",
                      weight: 100,
                    },
                  },
                ],
              },
            },
          ],
        },
        {
          inStock: false,
          name: "Chair",
          price: 499,
          shippingEstimate: null,
          upc: "4",
          weight: 100,
          reviews: [
            {
              id: "10",
              body: "Ut enim ad minima veniam, quis nostrum exercitationem ullam corporis suscipit laboriosam, nisi ut aliquid ex ea commodi consequatur? Quis autem",
              author: {
                id: "1",
                username: "urigo",
                name: "Uri Goldshtein",
                reviews: [
                  {
                    id: "1",
                    body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                    product: {
                      inStock: true,
                      name: "Table",
                      price: 899,
                      shippingEstimate: null,
                      upc: "1",
                      weight: 100,
                    },
                  },
                  {
                    id: "2",
                    body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                    product: {
                      inStock: true,
                      name: "Table",
                      price: 899,
                      shippingEstimate: null,
                      upc: "1",
                      weight: 100,
                    },
                  },
                ],
              },
            },
            {
              id: "11",
              body: "At vero eos et accusamus et iusto odio dignissimos ducimus qui blanditiis praesentium voluptatum deleniti atque corrupti quos dolores et quas molestias excepturi sint occaecati cupiditate non provident, similique sunt in culpa qui officia deserunt mollitia animi, id est laborum et dolorum fuga. Et harum quidem rerum facilis est et expedita distinctio. Nam libero tempore, cum soluta nobis est eligendi optio cumque nihil impedit quo minus id quod maxime placeat facere possimus, omnis voluptas assumenda est, omnis dolor repellendus. Temporibus autem quibusdam et aut officiis debitis aut rerum necessitatibus saepe eveniet ut et voluptates repudiandae sint et molestiae non recusandae. Itaque earum rerum hic tenetur a sapiente delectus, ut aut reiciendis voluptatibus maiores alias consequatur aut perferendis doloribus asperiores repellat.",
              author: {
                id: "1",
                username: "urigo",
                name: "Uri Goldshtein",
                reviews: [
                  {
                    id: "1",
                    body: "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
                    product: {
                      inStock: true,
                      name: "Table",
                      price: 899,
                      shippingEstimate: null,
                      upc: "1",
                      weight: 100,
                    },
                  },
                  {
                    id: "2",
                    body: "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugi",
                    product: {
                      inStock: true,
                      name: "Table",
                      price: 899,
                      shippingEstimate: null,
                      upc: "1",
                      weight: 100,
                    },
                  },
                ],
              },
            },
          ],
        },
        {
          inStock: true,
          name: "TV",
          price: 1299,
          shippingEstimate: null,
          upc: "5",
          weight: 1000,
          reviews: [],
        },
      ],
    },
  };
  return checkRecursive(x, expectedStructure);
}
