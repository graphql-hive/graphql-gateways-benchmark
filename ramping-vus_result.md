## Overview for: `ramping-vus`


This scenario runs 4 subgraphs and a GraphQL gateway with Federation spec, and runs a heavy query. We are running a heavy load of concurrent VUs to measure response time and other stats, during stress. It measure things like memory usage, CPU usage, response times. It also includes a summary of the entire execution, and metrics information about HTTP execution times.


This scenario was running 500 VUs over 60s


### Comparison


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/8e28051e-aaae-486e-081c-24a83ffd8b00/public" alt="Comparison" />


| Gateway                     | RPS ⬇️ |          Requests           |        Duration         | Notes                                                                                        |
| :-------------------------- | :----: | :-------------------------: | :---------------------: | :------------------------------------------------------------------------------------------- |
| apollo-gateway              |  3609  | 217207 total, 217207 failed |   avg: 0ms, p95: 0ms    | ❌ 217207 failed requests, 216207 non-200 responses, non-compatible response structure (500) |
| cosmo                       |  2868  |   178997 total, 0 failed    |  avg: 78ms, p95: 186ms  | ✅                                                                                           |
| hive-router                 |  2056  |   128186 total, 0 failed    | avg: 108ms, p95: 259ms  | ✅                                                                                           |
| hive-gateway-router-runtime |  2009  |   127347 total, 0 failed    | avg: 109ms, p95: 244ms  | ✅                                                                                           |
| hive-gateway                |  1660  |   111516 total, 0 failed    | avg: 125ms, p95: 269ms  | ✅                                                                                           |
| apollo-router               |  375   |    25336 total, 0 failed    | avg: 556ms, p95: 1304ms | ✅                                                                                           |



<details>
  <summary>Summary for: apollo-gateway</summary>

  **K6 Output**




```
     ✗ response code was 200
      ↳  0% — ✓ 0 / ✗ 216207
     ✓ no graphql errors
     ✗ valid response structure
      ↳  99% — ✓ 215707 / ✗ 500

     checks.....................: 66.58%  ✓ 431914      ✗ 216707
     data_received..............: 0 B     0 B/s
     data_sent..................: 0 B     0 B/s
     http_req_blocked...........: avg=0s      min=0s      med=0s      max=0s       p(90)=0s      p(95)=0s       p(99.9)=0s      
     http_req_connecting........: avg=0s      min=0s      med=0s      max=0s       p(90)=0s      p(95)=0s       p(99.9)=0s      
     http_req_duration..........: avg=0s      min=0s      med=0s      max=0s       p(90)=0s      p(95)=0s       p(99.9)=0s      
     http_req_failed............: 100.00% ✓ 217207      ✗ 0     
     http_req_receiving.........: avg=0s      min=0s      med=0s      max=0s       p(90)=0s      p(95)=0s       p(99.9)=0s      
     http_req_sending...........: avg=0s      min=0s      med=0s      max=0s       p(90)=0s      p(95)=0s       p(99.9)=0s      
     http_req_tls_handshaking...: avg=0s      min=0s      med=0s      max=0s       p(90)=0s      p(95)=0s       p(99.9)=0s      
     http_req_waiting...........: avg=0s      min=0s      med=0s      max=0s       p(90)=0s      p(95)=0s       p(99.9)=0s      
     http_reqs..................: 217207  3609.182462/s
     iteration_duration.........: avg=64.72ms min=85.03µs med=65.99ms max=269.18ms p(90)=113.2ms p(95)=134.83ms p(99.9)=197.45ms
     iterations.................: 216207  3592.566136/s
     success_rate...............: 0.00%   ✓ 0           ✗ 215707
     vus........................: 67      min=3         max=496 
     vus_max....................: 500     min=500       max=500 
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/fdf7ba8f-3799-487a-10ce-18fecc78c500/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/9dc6aac0-693a-4393-736a-ae9e69a81d00/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: cosmo</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 533991      ✗ 0     
     data_received..................: 16 GB   252 MB/s
     data_sent......................: 208 MB  3.3 MB/s
     http_req_blocked...............: avg=238.06µs min=400ns    med=1.35µs  max=248.87ms p(90)=2.63µs   p(95)=3.26µs   p(99.9)=101.41ms
     http_req_connecting............: avg=234.84µs min=0s       med=0s      max=248.84ms p(90)=0s       p(95)=0s       p(99.9)=100.83ms
     http_req_duration..............: avg=77.84ms  min=273.6µs  med=74.3ms  max=350.46ms p(90)=154.82ms p(95)=186.18ms p(99.9)=255.26ms
       { expected_response:true }...: avg=77.84ms  min=273.6µs  med=74.3ms  max=350.46ms p(90)=154.82ms p(95)=186.18ms p(99.9)=255.26ms
     http_req_failed................: 0.00%   ✓ 0           ✗ 178997
     http_req_receiving.............: avg=356.11µs min=9.41µs   med=27.1µs  max=240.07ms p(90)=120.17µs p(95)=249.95µs p(99.9)=51.38ms 
     http_req_sending...............: avg=194.19µs min=1.62µs   med=5.61µs  max=90.72ms  p(90)=12.27µs  p(95)=70.66µs  p(99.9)=42.84ms 
     http_req_tls_handshaking.......: avg=0s       min=0s       med=0s      max=0s       p(90)=0s       p(95)=0s       p(99.9)=0s      
     http_req_waiting...............: avg=77.29ms  min=235.16µs med=73.79ms max=265.51ms p(90)=153.71ms p(95)=185.09ms p(99.9)=253.05ms
     http_reqs......................: 178997  2868.45799/s
     iteration_duration.............: avg=78.64ms  min=382.04µs med=74.96ms max=478.95ms p(90)=156.09ms p(95)=187.53ms p(99.9)=259.7ms 
     iterations.....................: 177997  2852.432816/s
     success_rate...................: 100.00% ✓ 177997      ✗ 0     
     vus............................: 75      min=0         max=494 
     vus_max........................: 500     min=500       max=500 
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/40fc2d35-e935-4d92-4208-502cb32b1400/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/bf35e271-b9f0-4eb4-7f6e-d7742a3bb800/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: hive-router</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 381558      ✗ 0     
     data_received..................: 11 GB   180 MB/s
     data_sent......................: 149 MB  2.4 MB/s
     http_req_blocked...............: avg=471.68µs min=734ns    med=2.07µs   max=523.3ms  p(90)=3.97µs   p(95)=5.01µs   p(99.9)=164.96ms
     http_req_connecting............: avg=466.31µs min=0s       med=0s       max=523.24ms p(90)=0s       p(95)=0s       p(99.9)=164.48ms
     http_req_duration..............: avg=108.36ms min=424.04µs med=101.55ms max=412.38ms p(90)=217.71ms p(95)=259.44ms p(99.9)=358.97ms
       { expected_response:true }...: avg=108.36ms min=424.04µs med=101.55ms max=412.38ms p(90)=217.71ms p(95)=259.44ms p(99.9)=358.97ms
     http_req_failed................: 0.00%   ✓ 0           ✗ 128186
     http_req_receiving.............: avg=539.92µs min=22.42µs  med=48.44µs  max=136.15ms p(90)=123.3µs  p(95)=363.72µs p(99.9)=73.56ms 
     http_req_sending...............: avg=375.37µs min=2.72µs   med=8.17µs   max=128.71ms p(90)=20.64µs  p(95)=102.46µs p(99.9)=72.31ms 
     http_req_tls_handshaking.......: avg=0s       min=0s       med=0s       max=0s       p(90)=0s       p(95)=0s       p(99.9)=0s      
     http_req_waiting...............: avg=107.45ms min=387.91µs med=100.52ms max=375.6ms  p(90)=215.98ms p(95)=257.53ms p(99.9)=355.38ms
     http_reqs......................: 128186  2056.576748/s
     iteration_duration.............: avg=110.12ms min=583.45µs med=103.16ms max=738.51ms p(90)=221.1ms  p(95)=263.48ms p(99.9)=383.19ms
     iterations.....................: 127186  2040.533055/s
     success_rate...................: 100.00% ✓ 127186      ✗ 0     
     vus............................: 74      min=0         max=494 
     vus_max........................: 500     min=500       max=500 
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/7b6fd31f-99e0-444c-5115-1a07be668300/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/dd4220a8-f2ff-49aa-6173-23c91332d000/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: hive-gateway-router-runtime</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 379041      ✗ 0     
     data_received..................: 11 GB   176 MB/s
     data_sent......................: 148 MB  2.3 MB/s
     http_req_blocked...............: avg=425.37µs min=721ns   med=2.3µs    max=332.6ms  p(90)=3.62µs   p(95)=4.37µs   p(99.9)=153.22ms
     http_req_connecting............: avg=419.32µs min=0s      med=0s       max=332.54ms p(90)=0s       p(95)=0s       p(99.9)=152.35ms
     http_req_duration..............: avg=108.91ms min=1.5ms   med=104.78ms max=373.44ms p(90)=203.78ms p(95)=244.02ms p(99.9)=325.52ms
       { expected_response:true }...: avg=108.91ms min=1.5ms   med=104.78ms max=373.44ms p(90)=203.78ms p(95)=244.02ms p(99.9)=325.52ms
     http_req_failed................: 0.00%   ✓ 0           ✗ 127347
     http_req_receiving.............: avg=496.62µs min=20.18µs med=49.03µs  max=168.87ms p(90)=104.95µs p(95)=288.83µs p(99.9)=65.43ms 
     http_req_sending...............: avg=350.59µs min=3.33µs  med=9.59µs   max=132.05ms p(90)=16.48µs  p(95)=78.71µs  p(99.9)=60.3ms  
     http_req_tls_handshaking.......: avg=0s       min=0s      med=0s       max=0s       p(90)=0s       p(95)=0s       p(99.9)=0s      
     http_req_waiting...............: avg=108.06ms min=1.41ms  med=103.86ms max=347.02ms p(90)=202.04ms p(95)=242.53ms p(99.9)=322.34ms
     http_reqs......................: 127347  2009.009597/s
     iteration_duration.............: avg=110.83ms min=1.68ms  med=105.82ms max=556.08ms p(90)=207.79ms p(95)=247.93ms p(99.9)=394.49ms
     iterations.....................: 126347  1993.233728/s
     success_rate...................: 100.00% ✓ 126347      ✗ 0     
     vus............................: 76      min=0         max=493 
     vus_max........................: 500     min=500       max=500 
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/50a680cb-4d15-4ad9-bbb4-82d073485b00/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/beefe901-4a52-430d-c492-fc1d8f79b100/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: hive-gateway</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 331548      ✗ 0     
     data_received..................: 9.8 GB  146 MB/s
     data_sent......................: 130 MB  1.9 MB/s
     http_req_blocked...............: avg=474.74µs min=741ns   med=2.28µs   max=407.35ms p(90)=3.74µs   p(95)=4.71µs   p(99.9)=158.81ms
     http_req_connecting............: avg=467.18µs min=0s      med=0s       max=317.64ms p(90)=0s       p(95)=0s       p(99.9)=155.54ms
     http_req_duration..............: avg=124.92ms min=5.26ms  med=118.18ms max=473.03ms p(90)=228.36ms p(95)=269.41ms p(99.9)=386.93ms
       { expected_response:true }...: avg=124.92ms min=5.26ms  med=118.18ms max=473.03ms p(90)=228.36ms p(95)=269.41ms p(99.9)=386.93ms
     http_req_failed................: 0.00%   ✓ 0           ✗ 111516
     http_req_receiving.............: avg=560.03µs min=21.84µs med=49.49µs  max=166.64ms p(90)=130.83µs p(95)=330.22µs p(99.9)=71.92ms 
     http_req_sending...............: avg=400.55µs min=3.61µs  med=9.19µs   max=133.17ms p(90)=23.81µs  p(95)=94.6µs   p(99.9)=64.29ms 
     http_req_tls_handshaking.......: avg=0s       min=0s      med=0s       max=0s       p(90)=0s       p(95)=0s       p(99.9)=0s      
     http_req_waiting...............: avg=123.96ms min=5.17ms  med=117.19ms max=401.25ms p(90)=226.41ms p(95)=268.01ms p(99.9)=384.89ms
     http_reqs......................: 111516  1660.486075/s
     iteration_duration.............: avg=126.74ms min=5.77ms  med=119.36ms max=767.46ms p(90)=230.86ms p(95)=271.72ms p(99.9)=403.97ms
     iterations.....................: 110516  1645.59596/s
     success_rate...................: 100.00% ✓ 110516      ✗ 0     
     vus............................: 63      min=0         max=496 
     vus_max........................: 500     min=500       max=500 
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/1d1ce137-bb98-46cb-cb35-b0c9909e7e00/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/74684953-81f0-4f98-c427-76b064c5d800/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: apollo-router</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 73008      ✗ 0    
     data_received..................: 2.2 GB  33 MB/s
     data_sent......................: 30 MB   438 kB/s
     http_req_blocked...............: avg=111.46µs min=839ns   med=3.16µs   max=186.25ms p(90)=4.85µs   p(95)=6.46µs   p(99.9)=26.89ms
     http_req_connecting............: avg=106.28µs min=0s      med=0s       max=186.18ms p(90)=0s       p(95)=0s       p(99.9)=26.82ms
     http_req_duration..............: avg=556.15ms min=5.95ms  med=503.27ms max=2.52s    p(90)=1.13s    p(95)=1.3s     p(99.9)=1.93s  
       { expected_response:true }...: avg=556.15ms min=5.95ms  med=503.27ms max=2.52s    p(90)=1.13s    p(95)=1.3s     p(99.9)=1.93s  
     http_req_failed................: 0.00%   ✓ 0          ✗ 25336
     http_req_receiving.............: avg=131.8µs  min=26.92µs med=62.4µs   max=96.25ms  p(90)=108.83µs p(95)=152.51µs p(99.9)=13.29ms
     http_req_sending...............: avg=132.01µs min=3.3µs   med=12.61µs  max=108.69ms p(90)=22.08µs  p(95)=73.61µs  p(99.9)=24.39ms
     http_req_tls_handshaking.......: avg=0s       min=0s      med=0s       max=0s       p(90)=0s       p(95)=0s       p(99.9)=0s     
     http_req_waiting...............: avg=555.89ms min=5.89ms  med=503ms    max=2.52s    p(90)=1.13s    p(95)=1.3s     p(99.9)=1.93s  
     http_reqs......................: 25336   375.466864/s
     iteration_duration.............: avg=579.38ms min=6.6ms   med=528.19ms max=2.52s    p(90)=1.15s    p(95)=1.31s    p(99.9)=1.94s  
     iterations.....................: 24336   360.647364/s
     success_rate...................: 100.00% ✓ 24336      ✗ 0    
     vus............................: 84      min=0        max=500
     vus_max........................: 500     min=500      max=500
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/ce836446-87cf-4dc6-7256-c3dd1da7d700/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/8e6c6cff-55e1-477b-d56e-d4883a07b100/public" alt="HTTP Overview" />


  </details>