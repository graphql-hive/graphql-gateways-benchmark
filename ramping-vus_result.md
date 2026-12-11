## Overview for: `ramping-vus`


This scenario runs 4 subgraphs and a GraphQL gateway with Federation spec, and runs a heavy query. We are running a heavy load of concurrent VUs to measure response time and other stats, during stress. It measure things like memory usage, CPU usage, response times. It also includes a summary of the entire execution, and metrics information about HTTP execution times.


This scenario was running 500 VUs over 60s


### Comparison


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/9205ad69-5843-4190-aafe-e3e4367ad000/public" alt="Comparison" />


| Gateway                     | RPS ⬇️ |        Requests        |         Duration         | Notes |
| :-------------------------- | :----: | :--------------------: | :----------------------: | :---- |
| hive-router                 |  3134  | 191671 total, 0 failed |  avg: 73ms, p95: 177ms   | ✅    |
| hive-gateway-router-runtime |  2604  | 162888 total, 0 failed |  avg: 86ms, p95: 194ms   | ✅    |
| cosmo                       |  2100  | 132656 total, 0 failed |  avg: 105ms, p95: 240ms  | ✅    |
| hive-gateway                |  1458  | 95210 total, 0 failed  |  avg: 146ms, p95: 313ms  | ✅    |
| apollo-router               |  400   | 26748 total, 0 failed  | avg: 527ms, p95: 1217ms  | ✅    |
| apollo-gateway              |  131   |  9268 total, 0 failed  | avg: 1360ms, p95: 2652ms | ✅    |



<details>
  <summary>Summary for: hive-router</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 572013      ✗ 0     
     data_received..................: 17 GB   275 MB/s
     data_sent......................: 223 MB  3.6 MB/s
     http_req_blocked...............: avg=217.11µs min=370ns    med=1.25µs  max=238.44ms p(90)=2.46µs   p(95)=3.07µs   p(99.9)=90.81ms 
     http_req_connecting............: avg=214.59µs min=0s       med=0s      max=238.34ms p(90)=0s       p(95)=0s       p(99.9)=89.84ms 
     http_req_duration..............: avg=72.7ms   min=161.79µs med=69.32ms max=294.35ms p(90)=146.62ms p(95)=176.83ms p(99.9)=242.94ms
       { expected_response:true }...: avg=72.7ms   min=161.79µs med=69.32ms max=294.35ms p(90)=146.62ms p(95)=176.83ms p(99.9)=242.94ms
     http_req_failed................: 0.00%   ✓ 0           ✗ 191671
     http_req_receiving.............: avg=334.2µs  min=8.62µs   med=28.52µs max=104.89ms p(90)=129.39µs p(95)=246.51µs p(99.9)=48.71ms 
     http_req_sending...............: avg=174.17µs min=1.49µs   med=5.1µs   max=93.98ms  p(90)=11.48µs  p(95)=66.55µs  p(99.9)=41.24ms 
     http_req_tls_handshaking.......: avg=0s       min=0s       med=0s      max=0s       p(90)=0s       p(95)=0s       p(99.9)=0s      
     http_req_waiting...............: avg=72.19ms  min=138.85µs med=68.81ms max=252.3ms  p(90)=145.61ms p(95)=175.78ms p(99.9)=241.6ms 
     http_reqs......................: 191671  3134.18304/s
     iteration_duration.............: avg=73.42ms  min=246.25µs med=69.93ms max=399.75ms p(90)=147.63ms p(95)=177.96ms p(99.9)=247.62ms
     iterations.....................: 190671  3117.831151/s
     success_rate...................: 100.00% ✓ 190671      ✗ 0     
     vus............................: 63      min=0         max=497 
     vus_max........................: 500     min=500       max=500 
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/2f379810-9c41-4484-bc32-84b235f10800/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/efefcced-7705-478c-9770-1c1aa7803600/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: hive-gateway-router-runtime</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 485664      ✗ 0     
     data_received..................: 14 GB   229 MB/s
     data_sent......................: 190 MB  3.0 MB/s
     http_req_blocked...............: avg=267.66µs min=370ns   med=1.59µs  max=258.74ms p(90)=3.03µs   p(95)=3.68µs   p(99.9)=107.23ms
     http_req_connecting............: avg=264.23µs min=0s      med=0s      max=258.69ms p(90)=0s       p(95)=0s       p(99.9)=106.99ms
     http_req_duration..............: avg=85.55ms  min=1.09ms  med=80.93ms max=304.56ms p(90)=165.73ms p(95)=194.38ms p(99.9)=266.19ms
       { expected_response:true }...: avg=85.55ms  min=1.09ms  med=80.93ms max=304.56ms p(90)=165.73ms p(95)=194.38ms p(99.9)=266.19ms
     http_req_failed................: 0.00%   ✓ 0           ✗ 162888
     http_req_receiving.............: avg=381.71µs min=11.48µs med=32.65µs max=103.08ms p(90)=116.53µs p(95)=270.15µs p(99.9)=52.03ms 
     http_req_sending...............: avg=223.55µs min=2.11µs  med=6.33µs  max=112.74ms p(90)=15.24µs  p(95)=76.77µs  p(99.9)=46.1ms  
     http_req_tls_handshaking.......: avg=0s       min=0s      med=0s      max=0s       p(90)=0s       p(95)=0s       p(99.9)=0s      
     http_req_waiting...............: avg=84.95ms  min=1.05ms  med=80.35ms max=277.84ms p(90)=164.56ms p(95)=193.25ms p(99.9)=264.13ms
     http_reqs......................: 162888  2604.078452/s
     iteration_duration.............: avg=86.47ms  min=1.17ms  med=81.57ms max=459.03ms p(90)=167.05ms p(95)=195.65ms p(99.9)=274.05ms
     iterations.....................: 161888  2588.091526/s
     success_rate...................: 100.00% ✓ 161888      ✗ 0     
     vus............................: 80      min=0         max=492 
     vus_max........................: 500     min=500       max=500 
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/68eab0a0-e23e-40df-af38-f9e2eea09e00/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/4a44d4aa-f952-4cd6-b119-a55c06bc0a00/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: cosmo</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 394968      ✗ 0     
     data_received..................: 12 GB   184 MB/s
     data_sent......................: 154 MB  2.4 MB/s
     http_req_blocked...............: avg=425.92µs min=751ns    med=2.13µs   max=337.5ms  p(90)=3.41µs   p(95)=4.42µs   p(99.9)=149.56ms
     http_req_connecting............: avg=420.57µs min=0s       med=0s       max=337.44ms p(90)=0s       p(95)=0s       p(99.9)=148.58ms
     http_req_duration..............: avg=104.97ms min=410.35µs med=99.88ms  max=379.44ms p(90)=199.42ms p(95)=239.82ms p(99.9)=332.24ms
       { expected_response:true }...: avg=104.97ms min=410.35µs med=99.88ms  max=379.44ms p(90)=199.42ms p(95)=239.82ms p(99.9)=332.24ms
     http_req_failed................: 0.00%   ✓ 0           ✗ 132656
     http_req_receiving.............: avg=495.6µs  min=17.79µs  med=42.29µs  max=134.92ms p(90)=100.76µs p(95)=289.66µs p(99.9)=65.72ms 
     http_req_sending...............: avg=330.74µs min=3.11µs   med=9.09µs   max=123.83ms p(90)=16.47µs  p(95)=81.1µs   p(99.9)=60.02ms 
     http_req_tls_handshaking.......: avg=0s       min=0s       med=0s       max=0s       p(90)=0s       p(95)=0s       p(99.9)=0s      
     http_req_waiting...............: avg=104.15ms min=377.09µs med=99.05ms  max=349.24ms p(90)=197.96ms p(95)=237.67ms p(99.9)=327.96ms
     http_reqs......................: 132656  2100.073218/s
     iteration_duration.............: avg=106.36ms min=544.71µs med=100.95ms max=562.03ms p(90)=201.29ms p(95)=242.5ms  p(99.9)=346.93ms
     iterations.....................: 131656  2084.242247/s
     success_rate...................: 100.00% ✓ 131656      ✗ 0     
     vus............................: 65      min=0         max=496 
     vus_max........................: 500     min=500       max=500 
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/ad003e7c-c5f5-4199-7a2c-9c11147f7c00/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/2933f31d-f4f6-42ca-0e62-1d5b8d832d00/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: hive-gateway</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 282630      ✗ 0    
     data_received..................: 8.4 GB  128 MB/s
     data_sent......................: 111 MB  1.7 MB/s
     http_req_blocked...............: avg=711.56µs min=1.24µs  med=3.08µs   max=430.51ms p(90)=4.67µs   p(95)=5.8µs    p(99.9)=210.17ms
     http_req_connecting............: avg=702.11µs min=0s      med=0s       max=430.46ms p(90)=0s       p(95)=0s       p(99.9)=206.99ms
     http_req_duration..............: avg=145.62ms min=3.82ms  med=139.81ms max=618.63ms p(90)=265.68ms p(95)=313.07ms p(99.9)=454.29ms
       { expected_response:true }...: avg=145.62ms min=3.82ms  med=139.81ms max=618.63ms p(90)=265.68ms p(95)=313.07ms p(99.9)=454.29ms
     http_req_failed................: 0.00%   ✓ 0           ✗ 95210
     http_req_receiving.............: avg=694.19µs min=28.56µs med=62.47µs  max=298.36ms p(90)=142.23µs p(95)=387.11µs p(99.9)=85.97ms 
     http_req_sending...............: avg=554.81µs min=5.42µs  med=12.2µs   max=144.99ms p(90)=29.55µs  p(95)=115.66µs p(99.9)=76.79ms 
     http_req_tls_handshaking.......: avg=0s       min=0s      med=0s       max=0s       p(90)=0s       p(95)=0s       p(99.9)=0s      
     http_req_waiting...............: avg=144.37ms min=3.46ms  med=138.67ms max=509.77ms p(90)=263.71ms p(95)=310.79ms p(99.9)=450.56ms
     http_reqs......................: 95210   1458.803903/s
     iteration_duration.............: avg=148.67ms min=4.01ms  med=141.29ms max=883.7ms  p(90)=270.67ms p(95)=320.6ms  p(99.9)=567.37ms
     iterations.....................: 94210   1443.481942/s
     success_rate...................: 100.00% ✓ 94210       ✗ 0    
     vus............................: 72      min=0         max=495
     vus_max........................: 500     min=500       max=500
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/b22a6919-e737-479a-465e-567eec8ac700/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/437ccf73-ee19-40f6-fde2-7db020bdb200/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: apollo-router</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 77244      ✗ 0    
     data_received..................: 2.3 GB  35 MB/s
     data_sent......................: 31 MB   467 kB/s
     http_req_blocked...............: avg=164.18µs min=1.43µs  med=3.03µs   max=167.19ms p(90)=4.67µs   p(95)=6.25µs   p(99.9)=40.13ms
     http_req_connecting............: avg=156.14µs min=0s      med=0s       max=167.15ms p(90)=0s       p(95)=0s       p(99.9)=39.37ms
     http_req_duration..............: avg=526.76ms min=5.62ms  med=487.56ms max=2.93s    p(90)=1.05s    p(95)=1.21s    p(99.9)=1.94s  
       { expected_response:true }...: avg=526.76ms min=5.62ms  med=487.56ms max=2.93s    p(90)=1.05s    p(95)=1.21s    p(99.9)=1.94s  
     http_req_failed................: 0.00%   ✓ 0          ✗ 26748
     http_req_receiving.............: avg=144.94µs min=31.17µs med=56.61µs  max=107.48ms p(90)=119.77µs p(95)=161.65µs p(99.9)=20.61ms
     http_req_sending...............: avg=184.88µs min=6.3µs   med=11.66µs  max=149.95ms p(90)=21.53µs  p(95)=70.43µs  p(99.9)=35.36ms
     http_req_tls_handshaking.......: avg=0s       min=0s      med=0s       max=0s       p(90)=0s       p(95)=0s       p(99.9)=0s     
     http_req_waiting...............: avg=526.43ms min=5.53ms  med=487.44ms max=2.93s    p(90)=1.05s    p(95)=1.21s    p(99.9)=1.94s  
     http_reqs......................: 26748   400.702416/s
     iteration_duration.............: avg=547.79ms min=5.9ms   med=509.18ms max=2.93s    p(90)=1.06s    p(95)=1.22s    p(99.9)=1.94s  
     iterations.....................: 25748   385.721766/s
     success_rate...................: 100.00% ✓ 25748      ✗ 0    
     vus............................: 106     min=0        max=500
     vus_max........................: 500     min=500      max=500
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/c614326b-5866-45e3-90b9-d2fe92d22a00/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/747e6821-87f0-476f-6389-1b6643cb6400/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: apollo-gateway</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 24804      ✗ 0    
     data_received..................: 814 MB  12 MB/s
     data_sent......................: 11 MB   158 kB/s
     http_req_blocked...............: avg=51.49µs min=1.3µs   med=3.2µs   max=53.2ms  p(90)=5.33µs   p(95)=9.15µs   p(99.9)=10.63ms
     http_req_connecting............: avg=45.15µs min=0s      med=0s      max=53.12ms p(90)=0s       p(95)=0s       p(99.9)=10.55ms
     http_req_duration..............: avg=1.35s   min=8.32ms  med=1.31s   max=18.24s  p(90)=2.41s    p(95)=2.65s    p(99.9)=16.49s 
       { expected_response:true }...: avg=1.35s   min=8.32ms  med=1.31s   max=18.24s  p(90)=2.41s    p(95)=2.65s    p(99.9)=16.49s 
     http_req_failed................: 0.00%   ✓ 0          ✗ 9268 
     http_req_receiving.............: avg=97.15µs min=32.77µs med=66.31µs max=15.92ms p(90)=123.17µs p(95)=147.12µs p(99.9)=5.13ms 
     http_req_sending...............: avg=52.69µs min=6.35µs  med=12.87µs max=21.4ms  p(90)=24.33µs  p(95)=42.68µs  p(99.9)=10.34ms
     http_req_tls_handshaking.......: avg=0s      min=0s      med=0s      max=0s      p(90)=0s       p(95)=0s       p(99.9)=0s     
     http_req_waiting...............: avg=1.35s   min=8.26ms  med=1.31s   max=18.24s  p(90)=2.41s    p(95)=2.65s    p(99.9)=16.49s 
     http_reqs......................: 9268    131.62897/s
     iteration_duration.............: avg=1.52s   min=11.22ms med=1.49s   max=18.27s  p(90)=2.46s    p(95)=2.74s    p(99.9)=16.78s 
     iterations.....................: 8268    117.426448/s
     success_rate...................: 100.00% ✓ 8268       ✗ 0    
     vus............................: 103     min=0        max=500
     vus_max........................: 500     min=500      max=500
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/9082e824-dea9-466f-cf54-0a1834a05100/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/fade7945-f354-4884-f4c1-c27ad1970500/public" alt="HTTP Overview" />


  </details>