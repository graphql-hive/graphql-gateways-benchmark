var builder = WebApplication.CreateBuilder(args);

builder.Logging.SetMinimumLevel(LogLevel.Warning);

// Fusion doesn't forward headers to subgraphs by default, and the subgraphs
// reject requests without the client's Authorization header.
builder.Services.AddHeaderPropagation(options => options.Headers.Add("Authorization"));
builder.Services.AddHttpClient("fusion").AddHeaderPropagation();

builder
    .AddGraphQLGateway()
    .AddFileSystemConfiguration("./gateway.far")
    // The other gateways in this benchmark do not run cost analysis, and the
    // benchmark query exceeds Fusion's default field cost limit (HC0047).
    .ModifyCostOptions(options => options.SkipAnalyzer = true);

var app = builder.Build();

app.UseHeaderPropagation();
app.MapGraphQL();
app.Run();
