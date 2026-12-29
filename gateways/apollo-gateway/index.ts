import { ApolloServer } from "@apollo/server";
import { ApolloGateway, RemoteGraphQLDataSource } from "@apollo/gateway";
import { startStandaloneServer } from "@apollo/server/standalone";
import { readFileSync } from "fs";
import cluster from "cluster";
import { availableParallelism } from "os";

async function main() {
  const workers = process.env.FORK
    ? parseInt(process.env.FORK)
    : availableParallelism();
  // The primary process doesn't serve requests when it has workers.
  if (cluster.isPrimary && workers > 1) {
    console.log(`Forking ${workers} workers...`);
    for (let i = 0; i < workers; i++) {
      cluster.fork();
    }
  } else {
    const supergraphSdl = readFileSync(
      process.env.SUPERGRAPH_PATH || "../../subgraphs/supergraph.graphql"
    ).toString();
    const gateway = new ApolloGateway({
      supergraphSdl,
      buildService({ url }) {
        return new RemoteGraphQLDataSource({
          url,
          willSendRequest({ request, context }) {
            const authorization = context?.headers?.authorization;
            if (typeof authorization === "string") {
              request.http.headers.set("authorization", authorization);
            }
          },
        });
      },
    });
    const server = new ApolloServer({ gateway });

    const { url } = await startStandaloneServer(server, {
      listen: { port: process.env.PORT ? parseInt(process.env.PORT) : 4000 },
      context: async ({ req }) => ({ headers: req.headers }),
    });

    console.log(`🚀  Server ready at ${url}`);
  }
}

main().catch(console.error);
