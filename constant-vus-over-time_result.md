## Overview for: `constant-vus-over-time`


This scenario runs 4 subgraphs and a GraphQL gateway with Federation spec, and runs a heavy query. It's being executed with a constant amount of VUs over a fixed amount of time. It measure things like memory usage, CPU usage, average RPS. It also includes a summary of the entire execution, and metrics information about HTTP execution times.


This scenario was running 50 VUs over 60s


### Comparison


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/a8b5d63b-340f-4e82-a5d2-3ed62e28d500/public" alt="Comparison" />


| Gateway                     | RPS ⬇️ |          Requests           |        Duration        | Notes                                                                                                                         |
| :-------------------------- | :----: | :-------------------------: | :--------------------: | :---------------------------------------------------------------------------------------------------------------------------- |
| grafbase                    |  2466  |   148537 total, 0 failed    |  avg: 20ms, p95: 41ms  | ✅                                                                                                                            |
| hive-router                 |  2251  |   135708 total, 0 failed    |  avg: 22ms, p95: 46ms  | ✅                                                                                                                            |
| cosmo                       |  2132  |   128576 total, 0 failed    |  avg: 23ms, p95: 48ms  | ✅                                                                                                                            |
| hive-gateway-router-runtime |  1974  | 119497 total, 119497 failed |  avg: 25ms, p95: 50ms  | ❌ 119497 failed requests, 119397 non-200 responses, 119397 unexpected GraphQL errors, non-compatible response structure (50) |
| hive-gateway                |  1773  |   107621 total, 0 failed    |  avg: 28ms, p95: 54ms  | ✅                                                                                                                            |
| apollo-router               |  366   |    22317 total, 0 failed    | avg: 134ms, p95: 175ms | ✅                                                                                                                            |
| apollo-gateway              |  115   |    7052 total, 0 failed     | avg: 426ms, p95: 501ms | ✅                                                                                                                            |



<details>
  <summary>Summary for: grafbase</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 445311      ✗ 0     
     data_received..................: 13 GB   217 MB/s
     data_sent......................: 173 MB  2.9 MB/s
     http_req_blocked...............: avg=2.53µs  min=420ns   med=1.5µs   max=3.74ms   p(90)=2.72µs  p(95)=3.44µs   p(99.9)=45.92µs
     http_req_connecting............: avg=620ns   min=0s      med=0s      max=3.71ms   p(90)=0s      p(95)=0s       p(99.9)=0s     
     http_req_duration..............: avg=20.08ms min=1.55ms  med=16.33ms max=318.16ms p(90)=34.85ms p(95)=41.09ms  p(99.9)=76.14ms
       { expected_response:true }...: avg=20.08ms min=1.55ms  med=16.33ms max=318.16ms p(90)=34.85ms p(95)=41.09ms  p(99.9)=76.14ms
     http_req_failed................: 0.00%   ✓ 0           ✗ 148537
     http_req_receiving.............: avg=82.52µs min=12.33µs med=27.54µs max=59.2ms   p(90)=73.16µs p(95)=182.42µs p(99.9)=11.29ms
     http_req_sending...............: avg=54.91µs min=2.18µs  med=5.77µs  max=153.66ms p(90)=14.99µs p(95)=74.29µs  p(99.9)=8.43ms 
     http_req_tls_handshaking.......: avg=0s      min=0s      med=0s      max=0s       p(90)=0s      p(95)=0s       p(99.9)=0s     
     http_req_waiting...............: avg=19.94ms min=1.49ms  med=16.22ms max=308.25ms p(90)=34.6ms  p(95)=40.83ms  p(99.9)=75.48ms
     http_reqs......................: 148537  2466.512594/s
     iteration_duration.............: avg=20.21ms min=2.77ms  med=16.46ms max=330.3ms  p(90)=34.98ms p(95)=41.21ms  p(99.9)=76.32ms
     iterations.....................: 148437  2464.852056/s
     success_rate...................: 100.00% ✓ 148437      ✗ 0     
     vus............................: 50      min=50        max=50  
     vus_max........................: 50      min=50        max=50  
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/8da627ac-4806-4ef1-50ec-db1f160cd400/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/fd292cef-9958-44b7-3570-04d65589c600/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: hive-router</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 406824      ✗ 0     
     data_received..................: 12 GB   198 MB/s
     data_sent......................: 158 MB  2.6 MB/s
     http_req_blocked...............: avg=6.25µs   min=692ns    med=1.89µs  max=15.18ms  p(90)=3.03µs  p(95)=3.86µs  p(99.9)=44.97µs
     http_req_connecting............: avg=4µs      min=0s       med=0s      max=15.14ms  p(90)=0s      p(95)=0s      p(99.9)=0s     
     http_req_duration..............: avg=21.95ms  min=260.43µs med=19.79ms max=416.88ms p(90)=40.07ms p(95)=46.25ms p(99.9)=81.08ms
       { expected_response:true }...: avg=21.95ms  min=260.43µs med=19.79ms max=416.88ms p(90)=40.07ms p(95)=46.25ms p(99.9)=81.08ms
     http_req_failed................: 0.00%   ✓ 0           ✗ 135708
     http_req_receiving.............: avg=140.88µs min=18.38µs  med=41.71µs max=141.98ms p(90)=99.62µs p(95)=200.7µs p(99.9)=21.22ms
     http_req_sending...............: avg=92.65µs  min=3.21µs   med=8.19µs  max=192.95ms p(90)=15.9µs  p(95)=76.09µs p(99.9)=19.92ms
     http_req_tls_handshaking.......: avg=0s       min=0s       med=0s      max=0s       p(90)=0s      p(95)=0s      p(99.9)=0s     
     http_req_waiting...............: avg=21.72ms  min=219.21µs med=19.59ms max=404.32ms p(90)=39.72ms p(95)=45.78ms p(99.9)=78.19ms
     http_reqs......................: 135708  2251.663503/s
     iteration_duration.............: avg=22.11ms  min=400.51µs med=19.94ms max=439.18ms p(90)=40.22ms p(95)=46.41ms p(99.9)=81.69ms
     iterations.....................: 135608  2250.004306/s
     success_rate...................: 100.00% ✓ 135608      ✗ 0     
     vus............................: 50      min=50        max=50  
     vus_max........................: 50      min=50        max=50  
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/a45c4f1d-6875-4908-884c-dbbdbf372c00/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/396f0256-662d-4ca3-2dbe-e3b7d424ec00/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: cosmo</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 385428      ✗ 0     
     data_received..................: 11 GB   187 MB/s
     data_sent......................: 150 MB  2.5 MB/s
     http_req_blocked...............: avg=4.12µs   min=711ns    med=2.11µs  max=8.28ms   p(90)=3.45µs   p(95)=4.43µs   p(99.9)=47.05µs
     http_req_connecting............: avg=1.62µs   min=0s       med=0s      max=8.25ms   p(90)=0s       p(95)=0s       p(99.9)=0s     
     http_req_duration..............: avg=23.17ms  min=609.26µs med=20.52ms max=406.67ms p(90)=41.86ms  p(95)=48.15ms  p(99.9)=90.79ms
       { expected_response:true }...: avg=23.17ms  min=609.26µs med=20.52ms max=406.67ms p(90)=41.86ms  p(95)=48.15ms  p(99.9)=90.79ms
     http_req_failed................: 0.00%   ✓ 0           ✗ 128576
     http_req_receiving.............: avg=152.45µs min=18.54µs  med=39.83µs max=64.94ms  p(90)=103.39µs p(95)=220.12µs p(99.9)=22.44ms
     http_req_sending...............: avg=95.84µs  min=3.06µs   med=8.87µs  max=354.35ms p(90)=17.85µs  p(95)=86.63µs  p(99.9)=18.44ms
     http_req_tls_handshaking.......: avg=0s       min=0s       med=0s      max=0s       p(90)=0s       p(95)=0s       p(99.9)=0s     
     http_req_waiting...............: avg=22.92ms  min=564µs    med=20.31ms max=405.47ms p(90)=41.46ms  p(95)=47.61ms  p(99.9)=85.86ms
     http_reqs......................: 128576  2132.666781/s
     iteration_duration.............: avg=23.34ms  min=745.41µs med=20.69ms max=429.01ms p(90)=42.03ms  p(95)=48.32ms  p(99.9)=91.44ms
     iterations.....................: 128476  2131.008099/s
     success_rate...................: 100.00% ✓ 128476      ✗ 0     
     vus............................: 50      min=50        max=50  
     vus_max........................: 50      min=50        max=50  
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/64e3eab8-4dd8-4f9d-a8c6-6d25a3377c00/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/4a4dbe8f-9730-4795-f0c7-fe2a60b81900/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: hive-gateway-router-runtime</summary>

  **K6 Output**




```
     ✗ response code was 200
      ↳  0% — ✓ 0 / ✗ 119397
     ✗ no graphql errors
      ↳  0% — ✓ 0 / ✗ 119397
     ✗ valid response structure
      ↳  99% — ✓ 119347 / ✗ 50

     checks.....................: 33.31%  ✓ 119347      ✗ 238844
     data_received..............: 40 MB   654 kB/s
     data_sent..................: 139 MB  2.3 MB/s
     http_req_blocked...........: avg=6.64µs  min=1.17µs  med=2.99µs  max=15ms     p(90)=4.17µs  p(95)=4.79µs  p(99.9)=45.96µs
     http_req_connecting........: avg=3.26µs  min=0s      med=0s      max=14.94ms  p(90)=0s      p(95)=0s      p(99.9)=0s     
     http_req_duration..........: avg=24.98ms min=2.95ms  med=21.64ms max=134.63ms p(90)=43.03ms p(95)=50.45ms p(99.9)=95.69ms
     http_req_failed............: 100.00% ✓ 119497      ✗ 0     
     http_req_receiving.........: avg=82.01µs min=11.73µs med=26.76µs max=60.5ms   p(90)=44.56µs p(95)=56.03µs p(99.9)=18.27ms
     http_req_sending...........: avg=52.87µs min=4.97µs  med=11.79µs max=43.47ms  p(90)=17.86µs p(95)=36.01µs p(99.9)=13.46ms
     http_req_tls_handshaking...: avg=0s      min=0s      med=0s      max=0s       p(90)=0s      p(95)=0s      p(99.9)=0s     
     http_req_waiting...........: avg=24.84ms min=2.03ms  med=21.55ms max=134.59ms p(90)=42.79ms p(95)=50.12ms p(99.9)=95.41ms
     http_reqs..................: 119497  1974.325115/s
     iteration_duration.........: avg=25.11ms min=3.03ms  med=21.77ms max=134.78ms p(90)=43.16ms p(95)=50.58ms p(99.9)=95.8ms 
     iterations.................: 119397  1972.672918/s
     success_rate...............: 0.00%   ✓ 0           ✗ 119397
     vus........................: 50      min=50        max=50  
     vus_max....................: 50      min=50        max=50  
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/3edfdd7d-1e7d-4965-94dd-a06c7fe9e600/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/c74f0fee-62fd-4c59-e3e6-8d6091047400/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: hive-gateway</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 322563      ✗ 0     
     data_received..................: 9.5 GB  156 MB/s
     data_sent......................: 125 MB  2.1 MB/s
     http_req_blocked...............: avg=4.88µs   min=711ns   med=2.19µs  max=9.66ms   p(90)=3.29µs   p(95)=3.94µs   p(99.9)=46.01µs 
     http_req_connecting............: avg=2.34µs   min=0s      med=0s      max=9.62ms   p(90)=0s       p(95)=0s       p(99.9)=0s      
     http_req_duration..............: avg=27.7ms   min=4.07ms  med=24.64ms max=466.11ms p(90)=46.25ms  p(95)=53.67ms  p(99.9)=141.76ms
       { expected_response:true }...: avg=27.7ms   min=4.07ms  med=24.64ms max=466.11ms p(90)=46.25ms  p(95)=53.67ms  p(99.9)=141.76ms
     http_req_failed................: 0.00%   ✓ 0           ✗ 107621
     http_req_receiving.............: avg=120.89µs min=20.71µs med=42.51µs max=259.77ms p(90)=103.22µs p(95)=208.48µs p(99.9)=18.8ms  
     http_req_sending...............: avg=87.54µs  min=3.03µs  med=8.89µs  max=316.73ms p(90)=22.05µs  p(95)=86.6µs   p(99.9)=16.9ms  
     http_req_tls_handshaking.......: avg=0s       min=0s      med=0s      max=0s       p(90)=0s       p(95)=0s       p(99.9)=0s      
     http_req_waiting...............: avg=27.49ms  min=4.02ms  med=24.48ms max=455.04ms p(90)=45.96ms  p(95)=53.31ms  p(99.9)=136.95ms
     http_reqs......................: 107621  1773.443778/s
     iteration_duration.............: avg=27.89ms  min=4.2ms   med=24.81ms max=515.59ms p(90)=46.43ms  p(95)=53.83ms  p(99.9)=148.25ms
     iterations.....................: 107521  1771.795918/s
     success_rate...................: 100.00% ✓ 107521      ✗ 0     
     vus............................: 50      min=50        max=50  
     vus_max........................: 50      min=50        max=50  
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/7d40128d-5cd3-4a29-8f2f-d23bbe38c500/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/caf54195-2c30-47f7-6cd4-59444023db00/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: apollo-router</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 66651      ✗ 0    
     data_received..................: 2.0 GB  32 MB/s
     data_sent......................: 26 MB   427 kB/s
     http_req_blocked...............: avg=10.66µs  min=1.26µs  med=3.21µs   max=6.31ms   p(90)=4.47µs   p(95)=5.11µs   p(99.9)=3.47ms  
     http_req_connecting............: avg=7.07µs   min=0s      med=0s       max=6.27ms   p(90)=0s       p(95)=0s       p(99.9)=3.45ms  
     http_req_duration..............: avg=134.27ms min=6.36ms  med=133.15ms max=606.95ms p(90)=164.95ms p(95)=175.05ms p(99.9)=425.44ms
       { expected_response:true }...: avg=134.27ms min=6.36ms  med=133.15ms max=606.95ms p(90)=164.95ms p(95)=175.05ms p(99.9)=425.44ms
     http_req_failed................: 0.00%   ✓ 0          ✗ 22317
     http_req_receiving.............: avg=87.48µs  min=29.77µs med=62.19µs  max=273.41ms p(90)=102.84µs p(95)=120.12µs p(99.9)=974.38µs
     http_req_sending...............: avg=80.34µs  min=5.09µs  med=12.72µs  max=455.4ms  p(90)=18.03µs  p(95)=24.92µs  p(99.9)=1.98ms  
     http_req_tls_handshaking.......: avg=0s       min=0s      med=0s       max=0s       p(90)=0s       p(95)=0s       p(99.9)=0s      
     http_req_waiting...............: avg=134.1ms  min=6.25ms  med=133.06ms max=595.5ms  p(90)=164.83ms p(95)=174.95ms p(99.9)=415.49ms
     http_reqs......................: 22317   366.996005/s
     iteration_duration.............: avg=135.15ms min=29.17ms med=133.49ms max=634.94ms p(90)=165.29ms p(95)=175.43ms p(99.9)=442.77ms
     iterations.....................: 22217   365.351537/s
     success_rate...................: 100.00% ✓ 22217      ✗ 0    
     vus............................: 50      min=50       max=50 
     vus_max........................: 50      min=50       max=50 
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/6f26ed93-f6ed-4fe9-a42c-7ef0a0fb7c00/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/77ddfa09-071c-4ac2-a92c-30a31f8dc900/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: apollo-gateway</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 20856      ✗ 0   
     data_received..................: 619 MB  10 MB/s
     data_sent......................: 8.2 MB  134 kB/s
     http_req_blocked...............: avg=34.67µs  min=971ns   med=2.44µs   max=9.33ms   p(90)=4.21µs   p(95)=4.76µs   p(99.9)=7.97ms  
     http_req_connecting............: avg=31.68µs  min=0s      med=0s       max=9.3ms    p(90)=0s       p(95)=0s       p(99.9)=7.95ms  
     http_req_duration..............: avg=426.4ms  min=7.12ms  med=425.77ms max=1.63s    p(90)=480.63ms p(95)=500.82ms p(99.9)=1.04s   
       { expected_response:true }...: avg=426.4ms  min=7.12ms  med=425.77ms max=1.63s    p(90)=480.63ms p(95)=500.82ms p(99.9)=1.04s   
     http_req_failed................: 0.00%   ✓ 0          ✗ 7052
     http_req_receiving.............: avg=70.8µs   min=23.98µs med=58.79µs  max=12.82ms  p(90)=107.62µs p(95)=125.92µs p(99.9)=319.81µs
     http_req_sending...............: avg=55.12µs  min=4.53µs  med=10.68µs  max=101.56ms p(90)=19.3µs   p(95)=22.06µs  p(99.9)=1.22ms  
     http_req_tls_handshaking.......: avg=0s       min=0s      med=0s       max=0s       p(90)=0s       p(95)=0s       p(99.9)=0s      
     http_req_waiting...............: avg=426.27ms min=7.06ms  med=425.67ms max=1.63s    p(90)=480.49ms p(95)=500.75ms p(99.9)=1.04s   
     http_reqs......................: 7052    115.379375/s
     iteration_duration.............: avg=432.89ms min=197.9ms med=426.68ms max=1.64s    p(90)=481.86ms p(95)=501.9ms  p(99.9)=1.06s   
     iterations.....................: 6952    113.743252/s
     success_rate...................: 100.00% ✓ 6952       ✗ 0   
     vus............................: 32      min=32       max=50
     vus_max........................: 50      min=50       max=50
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/43502395-d99b-4d4f-5abb-16ffc988de00/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/631c0962-d8ec-4031-0c7d-b4dfb300eb00/public" alt="HTTP Overview" />


  </details>