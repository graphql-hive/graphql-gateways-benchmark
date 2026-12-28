var builder = WebApplication.CreateBuilder(args);

builder.Logging.SetMinimumLevel(LogLevel.Warning);

// Handle a request on the thread that read it from the socket, instead of
// passing it on to the thread pool. Goes with the variables in run.sh.
builder.WebHost.UseSockets(options => options.UnsafePreferInlineScheduling = true);

// Fusion doesn't forward headers to subgraphs by default, and the subgraphs
// reject requests without the client's Authorization header.
builder.Services.AddHeaderPropagation(options => options.Headers.Add("Authorization"));
builder.Services
    .AddHttpClient("fusion")
    // They cost a little in every subgraph request, even when nothing is logged.
    .RemoveAllLoggers()
    .ConfigurePrimaryHttpMessageHandler(
        () => new SocketsHttpHandler
        {
            MaxConnectionsPerServer = 256,
            PooledConnectionIdleTimeout = TimeSpan.FromSeconds(100)
        })
    // Otherwise, all connections are replaced every two minutes.
    .SetHandlerLifetime(Timeout.InfiniteTimeSpan)
    .AddHeaderPropagation();

builder
    .AddGraphQLGateway()
    .AddFileSystemConfiguration("./gateway.far")
    // The other gateways in this benchmark do not run cost analysis, and the
    // benchmark query exceeds Fusion's default field cost limit (HC0047).
    .ModifyCostOptions(options => options.SkipAnalyzer = true);

var app = builder.Build();

app.UseHeaderPropagation();
app.MapGraphQLHttp();
app.Run();
