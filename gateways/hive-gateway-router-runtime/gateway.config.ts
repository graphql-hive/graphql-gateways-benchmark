import { defineConfig } from "@graphql-hive/gateway";
import { createUnifiedGraphHandler } from "@graphql-hive/router-runtime";

export const gatewayConfig = defineConfig({
  unifiedGraphHandler: createUnifiedGraphHandler({ entityReuse: true }),
  inboundInflightRequestDeduplication: true,
  propagateHeaders: {
    fromClientToSubgraphs({ request }) {
      const authorization = request.headers.get("authorization");
      return authorization ? { authorization } : undefined;
    },
  },
});
