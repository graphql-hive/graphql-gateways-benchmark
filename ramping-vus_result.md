## Overview for: `ramping-vus`


This scenario runs 4 subgraphs and a GraphQL gateway with Federation spec, and runs a heavy query. We are running a heavy load of concurrent VUs to measure response time and other stats, during stress. It measure things like memory usage, CPU usage, response times. It also includes a summary of the entire execution, and metrics information about HTTP execution times.


This scenario was running 500 VUs over 60s


### Comparison


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/1ef95f47-a71d-471f-7ac7-d7a0895c3f00/public" alt="Comparison" />


| Gateway                     | RPS ⬇️ |          Requests           |         Duration         | Notes                                                                                                                          |
| :-------------------------- | :----: | :-------------------------: | :----------------------: | :----------------------------------------------------------------------------------------------------------------------------- |
| hive-gateway-router-runtime |  2599  | 167739 total, 167739 failed |  avg: 83ms, p95: 174ms   | ❌ 167739 failed requests, 166739 non-200 responses, 166739 unexpected GraphQL errors, non-compatible response structure (500) |
| hive-router                 |  2312  |   143341 total, 0 failed    |  avg: 97ms, p95: 223ms   | ✅                                                                                                                             |
| cosmo                       |  2122  |   133156 total, 0 failed    |  avg: 105ms, p95: 233ms  | ✅                                                                                                                             |
| grafbase                    |  1755  |   110315 total, 0 failed    |  avg: 126ms, p95: 285ms  | ✅                                                                                                                             |
| hive-gateway                |  1643  |   110519 total, 0 failed    |  avg: 126ms, p95: 269ms  | ✅                                                                                                                             |
| apollo-router               |  590   |    37956 total, 0 failed    |  avg: 371ms, p95: 856ms  | ❌ 33 unexpected GraphQL errors                                                                                                |
| apollo-gateway              |  115   |    8308 total, 0 failed     | avg: 1476ms, p95: 2841ms | ✅                                                                                                                             |



<details>
  <summary>Summary for: hive-gateway-router-runtime</summary>

  **K6 Output**




```
     ✗ response code was 200
      ↳  0% — ✓ 0 / ✗ 166739
     ✗ no graphql errors
      ↳  0% — ✓ 0 / ✗ 166739
     ✗ valid response structure
      ↳  99% — ✓ 166239 / ✗ 500

     checks.....................: 33.23%  ✓ 166239      ✗ 333978
     data_received..............: 56 MB   861 kB/s
     data_sent..................: 195 MB  3.0 MB/s
     http_req_blocked...........: avg=194.01µs min=821ns  med=2.43µs  max=261.09ms p(90)=3.64µs   p(95)=4.24µs   p(99.9)=76ms    
     http_req_connecting........: avg=190.02µs min=0s     med=0s      max=252.65ms p(90)=0s       p(95)=0s       p(99.9)=75.61ms 
     http_req_duration..........: avg=83.07ms  min=1.78ms med=80.24ms max=329.32ms p(90)=141.33ms p(95)=174.18ms p(99.9)=283.68ms
     http_req_failed............: 100.00% ✓ 167739      ✗ 0     
     http_req_receiving.........: avg=308.35µs min=9.96µs med=24.02µs max=102.26ms p(90)=35.87µs  p(95)=53.74µs  p(99.9)=45.33ms 
     http_req_sending...........: avg=151.53µs min=3.46µs med=10.49µs max=94.17ms  p(90)=14.94µs  p(95)=26.18µs  p(99.9)=35.12ms 
     http_req_tls_handshaking...: avg=0s       min=0s     med=0s      max=0s       p(90)=0s       p(95)=0s       p(99.9)=0s      
     http_req_waiting...........: avg=82.61ms  min=1.74ms med=79.88ms max=326.81ms p(90)=140.37ms p(95)=173.36ms p(99.9)=282.24ms
     http_reqs..................: 167739  2599.054359/s
     iteration_duration.........: avg=83.94ms  min=1.88ms med=80.82ms max=472.12ms p(90)=142.44ms p(95)=175.34ms p(99.9)=289.18ms
     iterations.................: 166739  2583.559725/s
     success_rate...............: 0.00%   ✓ 0           ✗ 166739
     vus........................: 85      min=0         max=491 
     vus_max....................: 500     min=500       max=500 
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/139bc10d-a40d-4aa7-dae6-26dc39867d00/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/88b7428f-33dc-4a83-5fd7-dc32bb593600/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: hive-router</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 427023      ✗ 0     
     data_received..................: 13 GB   203 MB/s
     data_sent......................: 167 MB  2.7 MB/s
     http_req_blocked...............: avg=375.86µs min=761ns    med=1.93µs  max=301.98ms p(90)=3.14µs   p(95)=3.92µs   p(99.9)=142.97ms
     http_req_connecting............: avg=370.11µs min=0s       med=0s      max=301.94ms p(90)=0s       p(95)=0s       p(99.9)=142.09ms
     http_req_duration..............: avg=97.06ms  min=395.25µs med=93.31ms max=346.76ms p(90)=190.07ms p(95)=222.98ms p(99.9)=296.38ms
       { expected_response:true }...: avg=97.06ms  min=395.25µs med=93.31ms max=346.76ms p(90)=190.07ms p(95)=222.98ms p(99.9)=296.38ms
     http_req_failed................: 0.00%   ✓ 0           ✗ 143341
     http_req_receiving.............: avg=459.77µs min=16.63µs  med=44.57µs max=164.31ms p(90)=93.51µs  p(95)=270.58µs p(99.9)=61.47ms 
     http_req_sending...............: avg=284.71µs min=2.98µs   med=8.11µs  max=123.62ms p(90)=14.64µs  p(95)=71.09µs  p(99.9)=53.28ms 
     http_req_tls_handshaking.......: avg=0s       min=0s       med=0s      max=0s       p(90)=0s       p(95)=0s       p(99.9)=0s      
     http_req_waiting...............: avg=96.31ms  min=320.37µs med=92.59ms max=307.4ms  p(90)=188.56ms p(95)=221.64ms p(99.9)=294.08ms
     http_reqs......................: 143341  2312.848492/s
     iteration_duration.............: avg=98.37ms  min=515.3µs  med=94.24ms max=617.74ms p(90)=191.78ms p(95)=224.73ms p(99.9)=316.57ms
     iterations.....................: 142341  2296.713203/s
     success_rate...................: 100.00% ✓ 142341      ✗ 0     
     vus............................: 56      min=0         max=498 
     vus_max........................: 500     min=500       max=500 
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/516aa848-a386-4872-126f-147479c04b00/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/45c4d47b-11bf-47f4-67a7-bba49dee8e00/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: cosmo</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 396468      ✗ 0     
     data_received..................: 12 GB   186 MB/s
     data_sent......................: 155 MB  2.5 MB/s
     http_req_blocked...............: avg=397.95µs min=731ns    med=2.13µs  max=337.82ms p(90)=3.34µs   p(95)=4.23µs   p(99.9)=145.23ms
     http_req_connecting............: avg=394.1µs  min=0s       med=0s      max=318.08ms p(90)=0s       p(95)=0s       p(99.9)=144.63ms
     http_req_duration..............: avg=104.57ms min=300.8µs  med=95.33ms max=1.62s    p(90)=197.14ms p(95)=233ms    p(99.9)=1.51s   
       { expected_response:true }...: avg=104.57ms min=300.8µs  med=95.33ms max=1.62s    p(90)=197.14ms p(95)=233ms    p(99.9)=1.51s   
     http_req_failed................: 0.00%   ✓ 0           ✗ 133156
     http_req_receiving.............: avg=478.74µs min=17.6µs   med=41.19µs max=121.47ms p(90)=94.31µs  p(95)=277.6µs  p(99.9)=63.4ms  
     http_req_sending...............: avg=322.91µs min=2.95µs   med=8.99µs  max=125.03ms p(90)=15.41µs  p(95)=77.15µs  p(99.9)=58.93ms 
     http_req_tls_handshaking.......: avg=0s       min=0s       med=0s      max=0s       p(90)=0s       p(95)=0s       p(99.9)=0s      
     http_req_waiting...............: avg=103.77ms min=256.4µs  med=94.4ms  max=1.62s    p(90)=195.75ms p(95)=231.74ms p(99.9)=1.51s   
     http_reqs......................: 133156  2122.79154/s
     iteration_duration.............: avg=105.94ms min=393.52µs med=96.3ms  max=1.62s    p(90)=198.47ms p(95)=235.08ms p(99.9)=1.51s   
     iterations.....................: 132156  2106.849401/s
     success_rate...................: 100.00% ✓ 132156      ✗ 0     
     vus............................: 90      min=0         max=500 
     vus_max........................: 500     min=500       max=500 
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/0e281f4b-be4e-4e9e-aa46-d0553946a200/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/7807ee12-3ba9-49ef-9514-c7cc34637100/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: grafbase</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 327945      ✗ 0     
     data_received..................: 9.7 GB  154 MB/s
     data_sent......................: 128 MB  2.0 MB/s
     http_req_blocked...............: avg=523.28µs min=761ns   med=2.45µs   max=352.09ms p(90)=4.2µs    p(95)=6.1µs    p(99.9)=170.51ms
     http_req_connecting............: avg=516.17µs min=0s      med=0s       max=352.04ms p(90)=0s       p(95)=0s       p(99.9)=169.37ms
     http_req_duration..............: avg=125.98ms min=2.12ms  med=119.85ms max=457.36ms p(90)=241.88ms p(95)=284.79ms p(99.9)=395.45ms
       { expected_response:true }...: avg=125.98ms min=2.12ms  med=119.85ms max=457.36ms p(90)=241.88ms p(95)=284.79ms p(99.9)=395.45ms
     http_req_failed................: 0.00%   ✓ 0           ✗ 110315
     http_req_receiving.............: avg=596.01µs min=20.15µs med=51.87µs  max=151.19ms p(90)=121.72µs p(95)=351.67µs p(99.9)=75.61ms 
     http_req_sending...............: avg=419.23µs min=3.69µs  med=9.9µs    max=158.42ms p(90)=21.4µs   p(95)=100.3µs  p(99.9)=67.84ms 
     http_req_tls_handshaking.......: avg=0s       min=0s      med=0s       max=0s       p(90)=0s       p(95)=0s       p(99.9)=0s      
     http_req_waiting...............: avg=124.97ms min=2ms     med=118.9ms  max=416.12ms p(90)=239.95ms p(95)=282.97ms p(99.9)=391.34ms
     http_reqs......................: 110315  1755.538754/s
     iteration_duration.............: avg=128.11ms min=2.29ms  med=121.53ms max=738.97ms p(90)=244.99ms p(95)=288.54ms p(99.9)=424.51ms
     iterations.....................: 109315  1739.624883/s
     success_rate...................: 100.00% ✓ 109315      ✗ 0     
     vus............................: 91      min=0         max=500 
     vus_max........................: 500     min=500       max=500 
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/bc50c39e-fb53-4562-b171-dd74ca383500/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/661a7c61-da38-4c64-8ff1-279493954a00/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: hive-gateway</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 328557      ✗ 0     
     data_received..................: 9.7 GB  144 MB/s
     data_sent......................: 129 MB  1.9 MB/s
     http_req_blocked...............: avg=478.01µs min=701ns   med=2.24µs   max=368.45ms p(90)=3.72µs   p(95)=4.71µs   p(99.9)=160.46ms
     http_req_connecting............: avg=473.88µs min=0s      med=0s       max=368.36ms p(90)=0s       p(95)=0s       p(99.9)=160.36ms
     http_req_duration..............: avg=126.08ms min=4.79ms  med=120.88ms max=457.95ms p(90)=229.08ms p(95)=269.13ms p(99.9)=405.37ms
       { expected_response:true }...: avg=126.08ms min=4.79ms  med=120.88ms max=457.95ms p(90)=229.08ms p(95)=269.13ms p(99.9)=405.37ms
     http_req_failed................: 0.00%   ✓ 0           ✗ 110519
     http_req_receiving.............: avg=572.82µs min=21.97µs med=49.63µs  max=157.35ms p(90)=131.85µs p(95)=338.03µs p(99.9)=72.44ms 
     http_req_sending...............: avg=396.92µs min=3.64µs  med=9.03µs   max=124.71ms p(90)=24.11µs  p(95)=95.33µs  p(99.9)=67.46ms 
     http_req_tls_handshaking.......: avg=0s       min=0s      med=0s       max=0s       p(90)=0s       p(95)=0s       p(99.9)=0s      
     http_req_waiting...............: avg=125.11ms min=4.74ms  med=119.93ms max=455.9ms  p(90)=227.2ms  p(95)=266.47ms p(99.9)=401.49ms
     http_reqs......................: 110519  1643.775798/s
     iteration_duration.............: avg=127.91ms min=4.93ms  med=122.08ms max=694.82ms p(90)=231.17ms p(95)=272.31ms p(99.9)=429.63ms
     iterations.....................: 109519  1628.902556/s
     success_rate...................: 100.00% ✓ 109519      ✗ 0     
     vus............................: 69      min=0         max=496 
     vus_max........................: 500     min=500       max=500 
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/5ddc74d8-c465-4948-849a-3f7fb43cd000/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/9626a982-20f1-4430-20bb-217a7a3c8300/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: apollo-router</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✗ no graphql errors
      ↳  99% — ✓ 36923 / ✗ 33
     ✓ valid response structure

     checks.........................: 99.97% ✓ 110835     ✗ 33   
     data_received..................: 3.3 GB 52 MB/s
     data_sent......................: 44 MB  687 kB/s
     http_req_blocked...............: avg=44.52µs  min=541ns   med=1.95µs   max=78.7ms  p(90)=3.77µs   p(95)=5.09µs   p(99.9)=10.56ms
     http_req_connecting............: avg=41.18µs  min=0s      med=0s       max=78.62ms p(90)=0s       p(95)=0s       p(99.9)=10.5ms 
     http_req_duration..............: avg=370.77ms min=3.52ms  med=337.53ms max=1.38s   p(90)=771.47ms p(95)=856.11ms p(99.9)=1.15s  
       { expected_response:true }...: avg=370.77ms min=3.52ms  med=337.53ms max=1.38s   p(90)=771.47ms p(95)=856.11ms p(99.9)=1.15s  
     http_req_failed................: 0.00%  ✓ 0          ✗ 37956
     http_req_receiving.............: avg=76.48µs  min=14.08µs med=33.17µs  max=51.3ms  p(90)=74.08µs  p(95)=119.85µs p(99.9)=6.63ms 
     http_req_sending...............: avg=74.31µs  min=2.99µs  med=7.52µs   max=92.38ms p(90)=18.26µs  p(95)=47.39µs  p(99.9)=13.6ms 
     http_req_tls_handshaking.......: avg=0s       min=0s      med=0s       max=0s      p(90)=0s       p(95)=0s       p(99.9)=0s     
     http_req_waiting...............: avg=370.62ms min=3.48ms  med=337.43ms max=1.38s   p(90)=771.3ms  p(95)=855.94ms p(99.9)=1.15s  
     http_reqs......................: 37956  590.069697/s
     iteration_duration.............: avg=381.02ms min=3.68ms  med=349.4ms  max=1.38s   p(90)=776.25ms p(95)=859.57ms p(99.9)=1.15s  
     iterations.....................: 36956  574.523546/s
     success_rate...................: 99.91% ✓ 36923      ✗ 33   
     vus............................: 74     min=0        max=494
     vus_max........................: 500    min=500      max=500
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/d46c9990-2a1a-4a58-29ed-551bba7aaf00/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/ffa48844-d44f-4475-7b2b-96aa3fae5b00/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: apollo-gateway</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 21924      ✗ 0    
     data_received..................: 730 MB  10 MB/s
     data_sent......................: 10 MB   140 kB/s
     http_req_blocked...............: avg=56.99µs min=1.47µs  med=3.77µs  max=40.01ms p(90)=6.4µs    p(95)=13.82µs  p(99.9)=14.42ms
     http_req_connecting............: avg=50.16µs min=0s      med=0s      max=39.95ms p(90)=0s       p(95)=0s       p(99.9)=14.36ms
     http_req_duration..............: avg=1.47s   min=9.66ms  med=1.42s   max=20.53s  p(90)=2.6s     p(95)=2.84s    p(99.9)=19.08s 
       { expected_response:true }...: avg=1.47s   min=9.66ms  med=1.42s   max=20.53s  p(90)=2.6s     p(95)=2.84s    p(99.9)=19.08s 
     http_req_failed................: 0.00%   ✓ 0          ✗ 8308 
     http_req_receiving.............: avg=103.2µs min=34.66µs med=78.86µs max=33ms    p(90)=137.52µs p(95)=163.48µs p(99.9)=2.64ms 
     http_req_sending...............: avg=64.43µs min=6.57µs  med=15.15µs max=73.04ms p(90)=29.12µs  p(95)=45.7µs   p(99.9)=10.05ms
     http_req_tls_handshaking.......: avg=0s      min=0s      med=0s      max=0s      p(90)=0s       p(95)=0s       p(99.9)=0s     
     http_req_waiting...............: avg=1.47s   min=9.57ms  med=1.41s   max=20.53s  p(90)=2.6s     p(95)=2.84s    p(99.9)=19.08s 
     http_reqs......................: 8308    115.358219/s
     iteration_duration.............: avg=1.67s   min=9.96ms  med=1.66s   max=20.54s  p(90)=2.63s    p(95)=2.96s    p(99.9)=19.17s 
     iterations.....................: 7308    101.473022/s
     success_rate...................: 100.00% ✓ 7308       ✗ 0    
     vus............................: 86      min=0        max=500
     vus_max........................: 500     min=500      max=500
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/4b4f28ed-2c88-4d36-b55b-75a833fefc00/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/90338ae2-5ded-48e8-da43-d7fcea52c700/public" alt="HTTP Overview" />


  </details>