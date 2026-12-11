## Overview for: `ramping-vus`


This scenario runs 4 subgraphs and a GraphQL gateway with Federation spec, and runs a heavy query. We are running a heavy load of concurrent VUs to measure response time and other stats, during stress. It measure things like memory usage, CPU usage, response times. It also includes a summary of the entire execution, and metrics information about HTTP execution times.


This scenario was running 500 VUs over 60s


### Comparison


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/74dd3c85-2cb9-4e57-1fe8-917253845100/public" alt="Comparison" />


| Gateway                     | RPS ⬇️ |        Requests        |        Duration         | Notes |
| :-------------------------- | :----: | :--------------------: | :---------------------: | :---- |
| hive-router                 |  2412  | 149591 total, 0 failed |  avg: 93ms, p95: 219ms  | ✅    |
| hive-gateway                |  2273  | 144440 total, 0 failed |  avg: 96ms, p95: 224ms  | ✅    |
| hive-gateway-router-runtime |  2040  | 128934 total, 0 failed | avg: 108ms, p95: 240ms  | ✅    |
| cosmo                       |  1750  | 112189 total, 0 failed | avg: 124ms, p95: 274ms  | ✅    |
| apollo-router               |  591   | 38100 total, 0 failed  | avg: 370ms, p95: 854ms  | ✅    |
| apollo-gateway              |  240   | 15737 total, 0 failed  | avg: 874ms, p95: 1955ms | ✅    |



<details>
  <summary>Summary for: hive-router</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 445773      ✗ 0     
     data_received..................: 13 GB   212 MB/s
     data_sent......................: 174 MB  2.8 MB/s
     http_req_blocked...............: avg=340.61µs min=631ns    med=1.78µs  max=300.4ms  p(90)=3.3µs    p(95)=4.14µs   p(99.9)=132.17ms
     http_req_connecting............: avg=337.23µs min=0s       med=0s      max=300.3ms  p(90)=0s       p(95)=0s       p(99.9)=131.57ms
     http_req_duration..............: avg=93.11ms  min=372.03µs med=89.81ms max=405.07ms p(90)=183.3ms  p(95)=219.29ms p(99.9)=299.94ms
       { expected_response:true }...: avg=93.11ms  min=372.03µs med=89.81ms max=405.07ms p(90)=183.3ms  p(95)=219.29ms p(99.9)=299.94ms
     http_req_failed................: 0.00%   ✓ 0           ✗ 149591
     http_req_receiving.............: avg=433.51µs min=18.32µs  med=40.05µs max=271.76ms p(90)=101.06µs p(95)=292.42µs p(99.9)=60.95ms 
     http_req_sending...............: avg=285.88µs min=2.19µs   med=7.01µs  max=190.22ms p(90)=18.43µs  p(95)=81.96µs  p(99.9)=55.07ms 
     http_req_tls_handshaking.......: avg=0s       min=0s       med=0s      max=0s       p(90)=0s       p(95)=0s       p(99.9)=0s      
     http_req_waiting...............: avg=92.39ms  min=321.29µs med=89.1ms  max=316.61ms p(90)=181.72ms p(95)=217.99ms p(99.9)=297.15ms
     http_reqs......................: 149591  2412.326822/s
     iteration_duration.............: avg=94.23ms  min=488.01µs med=90.68ms max=558.71ms p(90)=184.86ms p(95)=220.85ms p(99.9)=314.78ms
     iterations.....................: 148591  2396.200672/s
     success_rate...................: 100.00% ✓ 148591      ✗ 0     
     vus............................: 57      min=0         max=498 
     vus_max........................: 500     min=500       max=500 
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/6948254b-ca51-43af-c0a7-d1d0a0d91000/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/6a150e3a-1a8d-4d9b-f5dc-881faae61100/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: hive-gateway</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 430320      ✗ 0     
     data_received..................: 13 GB   200 MB/s
     data_sent......................: 168 MB  2.6 MB/s
     http_req_blocked...............: avg=335.12µs min=400ns   med=1.75µs  max=308.21ms p(90)=3.41µs   p(95)=4.21µs   p(99.9)=126.14ms
     http_req_connecting............: avg=330.74µs min=0s      med=0s      max=308.13ms p(90)=0s       p(95)=0s       p(99.9)=125.46ms
     http_req_duration..............: avg=96.21ms  min=1.81ms  med=89.04ms max=363.72ms p(90)=187.14ms p(95)=224.21ms p(99.9)=308.76ms
       { expected_response:true }...: avg=96.21ms  min=1.81ms  med=89.04ms max=363.72ms p(90)=187.14ms p(95)=224.21ms p(99.9)=308.76ms
     http_req_failed................: 0.00%   ✓ 0           ✗ 144440
     http_req_receiving.............: avg=442.75µs min=12.73µs med=35.98µs max=118.97ms p(90)=147.23µs p(95)=308.49µs p(99.9)=59.65ms 
     http_req_sending...............: avg=276.05µs min=2.44µs  med=6.83µs  max=125.41ms p(90)=20.85µs  p(95)=90.01µs  p(99.9)=54.52ms 
     http_req_tls_handshaking.......: avg=0s       min=0s      med=0s      max=0s       p(90)=0s       p(95)=0s       p(99.9)=0s      
     http_req_waiting...............: avg=95.49ms  min=1.69ms  med=88.34ms max=350.36ms p(90)=185.66ms p(95)=222.76ms p(99.9)=306.26ms
     http_reqs......................: 144440  2273.732069/s
     iteration_duration.............: avg=97.61ms  min=1.93ms  med=89.88ms max=593.12ms p(90)=189.19ms p(95)=226.87ms p(99.9)=352.57ms
     iterations.....................: 143440  2257.990362/s
     success_rate...................: 100.00% ✓ 143440      ✗ 0     
     vus............................: 79      min=0         max=493 
     vus_max........................: 500     min=500       max=500 
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/e7121d20-b3f3-484b-a23b-3ed4ab7d4900/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/21e7c87b-a32c-48d8-0d79-c0e5f94acb00/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: hive-gateway-router-runtime</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 383802      ✗ 0     
     data_received..................: 11 GB   179 MB/s
     data_sent......................: 150 MB  2.4 MB/s
     http_req_blocked...............: avg=420.55µs min=741ns   med=2.25µs   max=329.69ms p(90)=3.49µs   p(95)=4.3µs    p(99.9)=151.55ms
     http_req_connecting............: avg=413.47µs min=0s      med=0s       max=329.64ms p(90)=0s       p(95)=0s       p(99.9)=150.21ms
     http_req_duration..............: avg=108.02ms min=1.19ms  med=103.54ms max=486.18ms p(90)=203.88ms p(95)=240.26ms p(99.9)=337.86ms
       { expected_response:true }...: avg=108.02ms min=1.19ms  med=103.54ms max=486.18ms p(90)=203.88ms p(95)=240.26ms p(99.9)=337.86ms
     http_req_failed................: 0.00%   ✓ 0           ✗ 128934
     http_req_receiving.............: avg=505.53µs min=19.86µs med=48.42µs  max=332.67ms p(90)=106.16µs p(95)=284.22µs p(99.9)=64.85ms 
     http_req_sending...............: avg=329.49µs min=3.26µs  med=9.49µs   max=114.23ms p(90)=16.38µs  p(95)=78.44µs  p(99.9)=57.78ms 
     http_req_tls_handshaking.......: avg=0s       min=0s      med=0s       max=0s       p(90)=0s       p(95)=0s       p(99.9)=0s      
     http_req_waiting...............: avg=107.19ms min=1.15ms  med=102.75ms max=353.44ms p(90)=202.4ms  p(95)=238.8ms  p(99.9)=335.59ms
     http_reqs......................: 128934  2040.572165/s
     iteration_duration.............: avg=109.46ms min=1.3ms   med=104.46ms max=616.15ms p(90)=205.76ms p(95)=242.12ms p(99.9)=351.73ms
     iterations.....................: 127934  2024.745678/s
     success_rate...................: 100.00% ✓ 127934      ✗ 0     
     vus............................: 67      min=0         max=496 
     vus_max........................: 500     min=500       max=500 
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/c060cd3d-7715-43fa-b150-33d4c9a82d00/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/ed29e05b-b8c2-44d8-574a-fa8d53db9500/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: cosmo</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 333567      ✗ 0     
     data_received..................: 9.8 GB  154 MB/s
     data_sent......................: 131 MB  2.0 MB/s
     http_req_blocked...............: avg=585.49µs min=1.23µs   med=2.82µs   max=379.28ms p(90)=4.25µs   p(95)=5.53µs   p(99.9)=190.96ms
     http_req_connecting............: avg=579.37µs min=0s       med=0s       max=379.22ms p(90)=0s       p(95)=0s       p(99.9)=189.74ms
     http_req_duration..............: avg=123.68ms min=392.61µs med=117ms    max=432.32ms p(90)=235.98ms p(95)=274.47ms p(99.9)=373.59ms
       { expected_response:true }...: avg=123.68ms min=392.61µs med=117ms    max=432.32ms p(90)=235.98ms p(95)=274.47ms p(99.9)=373.59ms
     http_req_failed................: 0.00%   ✓ 0           ✗ 112189
     http_req_receiving.............: avg=606.52µs min=23.7µs   med=49.86µs  max=201.17ms p(90)=118.72µs p(95)=337.83µs p(99.9)=76.16ms 
     http_req_sending...............: avg=453.31µs min=5.26µs   med=11.37µs  max=123.88ms p(90)=20.7µs   p(95)=98.4µs   p(99.9)=70.76ms 
     http_req_tls_handshaking.......: avg=0s       min=0s       med=0s       max=0s       p(90)=0s       p(95)=0s       p(99.9)=0s      
     http_req_waiting...............: avg=122.62ms min=339.73µs med=116.04ms max=432.14ms p(90)=234.51ms p(95)=272.47ms p(99.9)=366.84ms
     http_reqs......................: 112189  1750.573304/s
     iteration_duration.............: avg=125.97ms min=559.65µs med=118.7ms  max=820.07ms p(90)=238.29ms p(95)=277.68ms p(99.9)=426.19ms
     iterations.....................: 111189  1734.969517/s
     success_rate...................: 100.00% ✓ 111189      ✗ 0     
     vus............................: 68      min=0         max=495 
     vus_max........................: 500     min=500       max=500 
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/26aaed45-c915-46cc-87f3-6c0fd4be4000/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/e09f1dc0-274d-40fe-3068-ba678a59e000/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: apollo-router</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 111300     ✗ 0    
     data_received..................: 3.3 GB  52 MB/s
     data_sent......................: 44 MB   689 kB/s
     http_req_blocked...............: avg=45.09µs  min=600ns   med=2.01µs   max=67.07ms p(90)=3.99µs   p(95)=5.33µs   p(99.9)=14.15ms
     http_req_connecting............: avg=40.95µs  min=0s      med=0s       max=67.02ms p(90)=0s       p(95)=0s       p(99.9)=13.61ms
     http_req_duration..............: avg=369.62ms min=3.41ms  med=329ms    max=1.7s    p(90)=753.69ms p(95)=853.73ms p(99.9)=1.27s  
       { expected_response:true }...: avg=369.62ms min=3.41ms  med=329ms    max=1.7s    p(90)=753.69ms p(95)=853.73ms p(99.9)=1.27s  
     http_req_failed................: 0.00%   ✓ 0          ✗ 38100
     http_req_receiving.............: avg=69.3µs   min=16.27µs med=34.54µs  max=44.51ms p(90)=78.22µs  p(95)=110.01µs p(99.9)=3.63ms 
     http_req_sending...............: avg=58.89µs  min=3.02µs  med=7.92µs   max=50.55ms p(90)=19.23µs  p(95)=34.93µs  p(99.9)=13.23ms
     http_req_tls_handshaking.......: avg=0s       min=0s      med=0s       max=0s      p(90)=0s       p(95)=0s       p(99.9)=0s     
     http_req_waiting...............: avg=369.49ms min=3.37ms  med=328.94ms max=1.7s    p(90)=753.6ms  p(95)=853.58ms p(99.9)=1.27s  
     http_reqs......................: 38100   591.841364/s
     iteration_duration.............: avg=379.79ms min=3.69ms  med=341.49ms max=1.7s    p(90)=758.33ms p(95)=858.36ms p(99.9)=1.27s  
     iterations.....................: 37100   576.30747/s
     success_rate...................: 100.00% ✓ 37100      ✗ 0    
     vus............................: 75      min=0        max=494
     vus_max........................: 500     min=500      max=500
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/6cec36a7-c9e9-4c26-3c65-9a35c82f4400/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/bbeca897-0160-4265-8439-894a29b57f00/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: apollo-gateway</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 44211      ✗ 0    
     data_received..................: 1.4 GB  21 MB/s
     data_sent......................: 19 MB   284 kB/s
     http_req_blocked...............: avg=19.06µs  min=490ns   med=2.53µs   max=27.84ms p(90)=4.71µs  p(95)=6.25µs   p(99.9)=2.1ms 
     http_req_connecting............: avg=14.73µs  min=0s      med=0s       max=27.78ms p(90)=0s      p(95)=0s       p(99.9)=2.06ms
     http_req_duration..............: avg=873.85ms min=4.33ms  med=828.91ms max=9.73s   p(90)=1.67s   p(95)=1.95s    p(99.9)=8.3s  
       { expected_response:true }...: avg=873.85ms min=4.33ms  med=828.91ms max=9.73s   p(90)=1.67s   p(95)=1.95s    p(99.9)=8.3s  
     http_req_failed................: 0.00%   ✓ 0          ✗ 15737
     http_req_receiving.............: avg=62.18µs  min=14.82µs med=45.24µs  max=12.05ms p(90)=89.44µs p(95)=109.56µs p(99.9)=1.64ms
     http_req_sending...............: avg=27.49µs  min=2.97µs  med=10.06µs  max=11.23ms p(90)=20.59µs p(95)=28.49µs  p(99.9)=4.79ms
     http_req_tls_handshaking.......: avg=0s       min=0s      med=0s       max=0s      p(90)=0s      p(95)=0s       p(99.9)=0s    
     http_req_waiting...............: avg=873.76ms min=4.29ms  med=828.84ms max=9.73s   p(90)=1.67s   p(95)=1.95s    p(99.9)=8.3s  
     http_reqs......................: 15737   240.780903/s
     iteration_duration.............: avg=933.21ms min=4.82ms  med=898.98ms max=9.74s   p(90)=1.69s   p(95)=1.97s    p(99.9)=8.43s 
     iterations.....................: 14737   225.480598/s
     success_rate...................: 100.00% ✓ 14737      ✗ 0    
     vus............................: 81      min=0        max=500
     vus_max........................: 500     min=500      max=500
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/7a0bf3d6-0c0c-4af5-8331-fbbdab2da400/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/8136cd8e-2fe1-40c1-8852-94c7f1c0e600/public" alt="HTTP Overview" />


  </details>