## Overview for: `constant-vus-over-time`


This scenario runs 4 subgraphs and a GraphQL gateway with Federation spec, and runs a heavy query. It's being executed with a constant amount of VUs over a fixed amount of time. It measure things like memory usage, CPU usage, average RPS. It also includes a summary of the entire execution, and metrics information about HTTP execution times.


This scenario was running 50 VUs over 60s


### Comparison


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/33704c1a-5ea8-4ef3-10fe-20ba9e2a3e00/public" alt="Comparison" />


| Gateway                     | RPS ⬇️ |          Requests           |        Duration        | Notes                                                                                       |
| :-------------------------- | :----: | :-------------------------: | :--------------------: | :------------------------------------------------------------------------------------------ |
| apollo-gateway              |  5418  | 325496 total, 325496 failed |   avg: 0ms, p95: 0ms   | ❌ 325496 failed requests, 325396 non-200 responses, non-compatible response structure (50) |
| cosmo                       |  3353  |   202050 total, 0 failed    |  avg: 15ms, p95: 38ms  | ✅                                                                                          |
| hive-gateway-router-runtime |  2696  |   162672 total, 0 failed    |  avg: 18ms, p95: 41ms  | ✅                                                                                          |
| hive-router                 |  1840  |   110890 total, 0 failed    |  avg: 27ms, p95: 51ms  | ✅                                                                                          |
| hive-gateway                |  1839  |   111575 total, 0 failed    |  avg: 27ms, p95: 53ms  | ✅                                                                                          |
| apollo-router               |  428   |    25963 total, 0 failed    | avg: 115ms, p95: 155ms | ✅                                                                                          |



<details>
  <summary>Summary for: apollo-gateway</summary>

  **K6 Output**




```
     ✗ response code was 200
      ↳  0% — ✓ 0 / ✗ 325396
     ✓ no graphql errors
     ✗ valid response structure
      ↳  99% — ✓ 325346 / ✗ 50

     checks.....................: 66.66%  ✓ 650742      ✗ 325446
     data_received..............: 0 B     0 B/s
     data_sent..................: 0 B     0 B/s
     http_req_blocked...........: avg=0s     min=0s      med=0s     max=0s     p(90)=0s      p(95)=0s      p(99.9)=0s     
     http_req_connecting........: avg=0s     min=0s      med=0s     max=0s     p(90)=0s      p(95)=0s      p(99.9)=0s     
     http_req_duration..........: avg=0s     min=0s      med=0s     max=0s     p(90)=0s      p(95)=0s      p(99.9)=0s     
     http_req_failed............: 100.00% ✓ 325496      ✗ 0     
     http_req_receiving.........: avg=0s     min=0s      med=0s     max=0s     p(90)=0s      p(95)=0s      p(99.9)=0s     
     http_req_sending...........: avg=0s     min=0s      med=0s     max=0s     p(90)=0s      p(95)=0s      p(99.9)=0s     
     http_req_tls_handshaking...: avg=0s     min=0s      med=0s     max=0s     p(90)=0s      p(95)=0s      p(99.9)=0s     
     http_req_waiting...........: avg=0s     min=0s      med=0s     max=0s     p(90)=0s      p(95)=0s      p(99.9)=0s     
     http_reqs..................: 325496  5418.687302/s
     iteration_duration.........: avg=9.21ms min=41.63µs med=5.52ms max=94.9ms p(90)=23.52ms p(95)=28.58ms p(99.9)=56.33ms
     iterations.................: 325396  5417.022554/s
     success_rate...............: 0.00%   ✓ 0           ✗ 325346
     vus........................: 19      min=19        max=50  
     vus_max....................: 50      min=50        max=50  
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/f17eb28f-c213-4981-9e58-312bb43f1300/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/a2330a5f-e7e1-44a4-e14e-cfe9c506d700/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: cosmo</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 605850      ✗ 0     
     data_received..................: 18 GB   294 MB/s
     data_sent......................: 235 MB  3.9 MB/s
     http_req_blocked...............: avg=1.99µs  min=390ns    med=1.21µs  max=4.02ms   p(90)=2.27µs  p(95)=2.86µs   p(99.9)=32.83µs
     http_req_connecting............: avg=482ns   min=0s       med=0s      max=3.98ms   p(90)=0s      p(95)=0s       p(99.9)=0s     
     http_req_duration..............: avg=14.74ms min=201.1µs  med=11.01ms max=332.18ms p(90)=29.96ms p(95)=37.68ms  p(99.9)=68.96ms
       { expected_response:true }...: avg=14.74ms min=201.1µs  med=11.01ms max=332.18ms p(90)=29.96ms p(95)=37.68ms  p(99.9)=68.96ms
     http_req_failed................: 0.00%   ✓ 0           ✗ 202050
     http_req_receiving.............: avg=76.37µs min=8.7µs    med=23.46µs max=271.32ms p(90)=55.61µs p(95)=147.98µs p(99.9)=11.94ms
     http_req_sending...............: avg=53.95µs min=1.4µs    med=4.76µs  max=314.74ms p(90)=10.27µs p(95)=55.92µs  p(99.9)=8.8ms  
     http_req_tls_handshaking.......: avg=0s      min=0s       med=0s      max=0s       p(90)=0s      p(95)=0s       p(99.9)=0s     
     http_req_waiting...............: avg=14.61ms min=179.31µs med=10.9ms  max=322.49ms p(90)=29.72ms p(95)=37.42ms  p(99.9)=65.39ms
     http_reqs......................: 202050  3353.298154/s
     iteration_duration.............: avg=14.85ms min=290.28µs med=11.12ms max=340.13ms p(90)=30.07ms p(95)=37.79ms  p(99.9)=69.15ms
     iterations.....................: 201950  3351.638516/s
     success_rate...................: 100.00% ✓ 201950      ✗ 0     
     vus............................: 50      min=50        max=50  
     vus_max........................: 50      min=50        max=50  
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/b7c1f69c-8df7-4902-fe61-1cd78adcf700/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/875ad7a6-e461-4020-14e1-8a2e7e5df400/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: hive-gateway-router-runtime</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 487716      ✗ 0     
     data_received..................: 14 GB   237 MB/s
     data_sent......................: 189 MB  3.1 MB/s
     http_req_blocked...............: avg=2.91µs  min=410ns    med=1.69µs  max=6.06ms   p(90)=2.99µs  p(95)=3.57µs   p(99.9)=38.35µs
     http_req_connecting............: avg=919ns   min=0s       med=0s      max=6.02ms   p(90)=0s      p(95)=0s       p(99.9)=0s     
     http_req_duration..............: avg=18.31ms min=728.92µs med=15.14ms max=364.19ms p(90)=34.49ms p(95)=41.28ms  p(99.9)=78.61ms
       { expected_response:true }...: avg=18.31ms min=728.92µs med=15.14ms max=364.19ms p(90)=34.49ms p(95)=41.28ms  p(99.9)=78.61ms
     http_req_failed................: 0.00%   ✓ 0           ✗ 162672
     http_req_receiving.............: avg=84.27µs min=12.27µs  med=30.38µs max=68.05ms  p(90)=71.65µs p(95)=171.41µs p(99.9)=10.87ms
     http_req_sending...............: avg=62.02µs min=2.19µs   med=6.53µs  max=341.1ms  p(90)=14.25µs p(95)=69.04µs  p(99.9)=9.65ms 
     http_req_tls_handshaking.......: avg=0s      min=0s       med=0s      max=0s       p(90)=0s      p(95)=0s       p(99.9)=0s     
     http_req_waiting...............: avg=18.16ms min=691.24µs med=15.02ms max=352.72ms p(90)=34.24ms p(95)=41.03ms  p(99.9)=77.26ms
     http_reqs......................: 162672  2696.680613/s
     iteration_duration.............: avg=18.44ms min=821.29µs med=15.27ms max=366.58ms p(90)=34.62ms p(95)=41.41ms  p(99.9)=78.96ms
     iterations.....................: 162572  2695.022872/s
     success_rate...................: 100.00% ✓ 162572      ✗ 0     
     vus............................: 50      min=50        max=50  
     vus_max........................: 50      min=50        max=50  
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/41998430-171d-4e08-0e91-9239217fe800/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/848ef148-7ddf-482a-42ef-52d588ee9800/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: hive-router</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 332370      ✗ 0     
     data_received..................: 9.7 GB  161 MB/s
     data_sent......................: 129 MB  2.1 MB/s
     http_req_blocked...............: avg=5.68µs   min=1.17µs   med=2.58µs  max=12.94ms  p(90)=4µs      p(95)=5.12µs   p(99.9)=51.81µs
     http_req_connecting............: avg=2.71µs   min=0s       med=0s      max=12.91ms  p(90)=0s       p(95)=0s       p(99.9)=0s     
     http_req_duration..............: avg=26.86ms  min=522.83µs med=25.41ms max=571.94ms p(90)=45.15ms  p(95)=50.84ms  p(99.9)=89.51ms
       { expected_response:true }...: avg=26.86ms  min=522.83µs med=25.41ms max=571.94ms p(90)=45.15ms  p(95)=50.84ms  p(99.9)=89.51ms
     http_req_failed................: 0.00%   ✓ 0           ✗ 110890
     http_req_receiving.............: avg=200.36µs min=24.96µs  med=57.73µs max=54.32ms  p(90)=128.55µs p(95)=275.53µs p(99.9)=25.53ms
     http_req_sending...............: avg=131.06µs min=5.41µs   med=10.53µs max=541.03ms p(90)=28.84µs  p(95)=102.84µs p(99.9)=24.83ms
     http_req_tls_handshaking.......: avg=0s       min=0s       med=0s      max=0s       p(90)=0s       p(95)=0s       p(99.9)=0s     
     http_req_waiting...............: avg=26.52ms  min=454.66µs med=25.16ms max=565.23ms p(90)=44.59ms  p(95)=50.13ms  p(99.9)=85.55ms
     http_reqs......................: 110890  1840.090791/s
     iteration_duration.............: avg=27.07ms  min=706.82µs med=25.6ms  max=606.74ms p(90)=45.34ms  p(95)=51.04ms  p(99.9)=90.7ms 
     iterations.....................: 110790  1838.431407/s
     success_rate...................: 100.00% ✓ 110790      ✗ 0     
     vus............................: 50      min=50        max=50  
     vus_max........................: 50      min=50        max=50  
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/db8c8947-1052-448d-2281-5c49cbaf5900/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/f7d3b02d-5c7f-4e86-7f17-783eff05fd00/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: hive-gateway</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 334425      ✗ 0     
     data_received..................: 9.8 GB  162 MB/s
     data_sent......................: 130 MB  2.1 MB/s
     http_req_blocked...............: avg=4.74µs   min=711ns   med=2.09µs  max=9.98ms   p(90)=3.18µs   p(95)=3.88µs   p(99.9)=45.31µs 
     http_req_connecting............: avg=2.24µs   min=0s      med=0s      max=9.93ms   p(90)=0s       p(95)=0s       p(99.9)=0s      
     http_req_duration..............: avg=26.73ms  min=3.69ms  med=23.78ms max=429.16ms p(90)=44.68ms  p(95)=52.51ms  p(99.9)=135.72ms
       { expected_response:true }...: avg=26.73ms  min=3.69ms  med=23.78ms max=429.16ms p(90)=44.68ms  p(95)=52.51ms  p(99.9)=135.72ms
     http_req_failed................: 0.00%   ✓ 0           ✗ 111575
     http_req_receiving.............: avg=122.81µs min=19.99µs med=42.67µs max=182.63ms p(90)=103.06µs p(95)=209.46µs p(99.9)=19.08ms 
     http_req_sending...............: avg=83.96µs  min=3.5µs   med=8.86µs  max=182.49ms p(90)=20.48µs  p(95)=84.55µs  p(99.9)=16.03ms 
     http_req_tls_handshaking.......: avg=0s       min=0s      med=0s      max=0s       p(90)=0s       p(95)=0s       p(99.9)=0s      
     http_req_waiting...............: avg=26.52ms  min=3.65ms  med=23.6ms  max=406.95ms p(90)=44.32ms  p(95)=52.08ms  p(99.9)=135.07ms
     http_reqs......................: 111575  1839.203992/s
     iteration_duration.............: avg=26.9ms   min=3.82ms  med=23.94ms max=473.17ms p(90)=44.84ms  p(95)=52.69ms  p(99.9)=136.8ms 
     iterations.....................: 111475  1837.555591/s
     success_rate...................: 100.00% ✓ 111475      ✗ 0     
     vus............................: 50      min=50        max=50  
     vus_max........................: 50      min=50        max=50  
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/da4a61a9-4b7c-47b7-5961-82b447d87a00/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/fff33a0b-2f5d-485e-35ef-7d9a2769f300/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: apollo-router</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 77589      ✗ 0    
     data_received..................: 2.3 GB  38 MB/s
     data_sent......................: 30 MB   498 kB/s
     http_req_blocked...............: avg=11.14µs  min=1.22µs  med=2.5µs    max=8.48ms   p(90)=4.21µs   p(95)=4.96µs   p(99.9)=3.97ms  
     http_req_connecting............: avg=8.12µs   min=0s      med=0s       max=8.44ms   p(90)=0s       p(95)=0s       p(99.9)=3.95ms  
     http_req_duration..............: avg=115.38ms min=4.47ms  med=114.13ms max=536.07ms p(90)=145.52ms p(95)=155.13ms p(99.9)=361.65ms
       { expected_response:true }...: avg=115.38ms min=4.47ms  med=114.13ms max=536.07ms p(90)=145.52ms p(95)=155.13ms p(99.9)=361.65ms
     http_req_failed................: 0.00%   ✓ 0          ✗ 25963
     http_req_receiving.............: avg=69.94µs  min=22.92µs med=50.47µs  max=15.93ms  p(90)=102.43µs p(95)=124.93µs p(99.9)=1.14ms  
     http_req_sending...............: avg=43.76µs  min=5.96µs  med=10.07µs  max=266.04ms p(90)=18.66µs  p(95)=24.58µs  p(99.9)=1.45ms  
     http_req_tls_handshaking.......: avg=0s       min=0s      med=0s       max=0s       p(90)=0s       p(95)=0s       p(99.9)=0s      
     http_req_waiting...............: avg=115.27ms min=4.38ms  med=114.03ms max=534.9ms  p(90)=145.42ms p(95)=155ms    p(99.9)=356.67ms
     http_reqs......................: 25963   428.581664/s
     iteration_duration.............: avg=116.06ms min=21.74ms med=114.43ms max=563.81ms p(90)=145.77ms p(95)=155.38ms p(99.9)=378.09ms
     iterations.....................: 25863   426.930924/s
     success_rate...................: 100.00% ✓ 25863      ✗ 0    
     vus............................: 50      min=50       max=50 
     vus_max........................: 50      min=50       max=50 
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/67c09f9a-4e88-4b01-39df-4d72b3c60c00/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/4f2dce70-1943-4c8c-6ab3-412d8fbcdb00/public" alt="HTTP Overview" />


  </details>