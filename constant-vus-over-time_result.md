## Overview for: `constant-vus-over-time`


This scenario runs 4 subgraphs and a GraphQL gateway with Federation spec, and runs a heavy query. It's being executed with a constant amount of VUs over a fixed amount of time. It measure things like memory usage, CPU usage, average RPS. It also includes a summary of the entire execution, and metrics information about HTTP execution times.


This scenario was running 50 VUs over 60s


### Comparison


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/9deb7730-f596-4f9a-5ccb-54fab2998300/public" alt="Comparison" />


| Gateway                     | RPS ⬇️ |        Requests        |        Duration        | Notes |
| :-------------------------- | :----: | :--------------------: | :--------------------: | :---- |
| hive-gateway-router-runtime |  2780  | 167656 total, 0 failed |  avg: 18ms, p95: 41ms  | ✅    |
| hive-router                 |  2296  | 138418 total, 0 failed |  avg: 22ms, p95: 46ms  | ✅    |
| hive-gateway                |  1842  | 111526 total, 0 failed |  avg: 27ms, p95: 53ms  | ✅    |
| cosmo                       |  1770  | 106952 total, 0 failed |  avg: 28ms, p95: 52ms  | ✅    |
| apollo-router               |  469   | 28424 total, 0 failed  | avg: 105ms, p95: 142ms | ✅    |
| apollo-gateway              |  101   |  6210 total, 0 failed  | avg: 485ms, p95: 569ms | ✅    |



<details>
  <summary>Summary for: hive-gateway-router-runtime</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 502668      ✗ 0     
     data_received..................: 15 GB   244 MB/s
     data_sent......................: 195 MB  3.2 MB/s
     http_req_blocked...............: avg=2.83µs  min=411ns    med=1.56µs  max=6.54ms   p(90)=2.65µs  p(95)=3.17µs   p(99.9)=31.62µs
     http_req_connecting............: avg=999ns   min=0s       med=0s      max=6.51ms   p(90)=0s      p(95)=0s       p(99.9)=0s     
     http_req_duration..............: avg=17.78ms min=687.44µs med=14.55ms max=369.75ms p(90)=34.3ms  p(95)=40.81ms  p(99.9)=74.39ms
       { expected_response:true }...: avg=17.78ms min=687.44µs med=14.55ms max=369.75ms p(90)=34.3ms  p(95)=40.81ms  p(99.9)=74.39ms
     http_req_failed................: 0.00%   ✓ 0           ✗ 167656
     http_req_receiving.............: avg=81.84µs min=9.92µs   med=27.99µs max=44.7ms   p(90)=61.55µs p(95)=159.88µs p(99.9)=14.04ms
     http_req_sending...............: avg=64.67µs min=1.88µs   med=6.27µs  max=355.48ms p(90)=12.55µs p(95)=64.36µs  p(99.9)=9.8ms  
     http_req_tls_handshaking.......: avg=0s      min=0s       med=0s      max=0s       p(90)=0s      p(95)=0s       p(99.9)=0s     
     http_req_waiting...............: avg=17.63ms min=656.56µs med=14.42ms max=367.69ms p(90)=34.05ms p(95)=40.57ms  p(99.9)=72.17ms
     http_reqs......................: 167656  2780.079283/s
     iteration_duration.............: avg=17.9ms  min=781.24µs med=14.68ms max=386.93ms p(90)=34.43ms p(95)=40.93ms  p(99.9)=74.63ms
     iterations.....................: 167556  2778.421079/s
     success_rate...................: 100.00% ✓ 167556      ✗ 0     
     vus............................: 50      min=50        max=50  
     vus_max........................: 50      min=50        max=50  
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/ab6de6cc-0c16-46a0-380c-784d286c9900/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/da2c56d6-46a2-43ed-088f-29c9a0e75300/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: hive-router</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 414954      ✗ 0     
     data_received..................: 12 GB   201 MB/s
     data_sent......................: 161 MB  2.7 MB/s
     http_req_blocked...............: avg=3.66µs   min=717ns    med=1.95µs  max=7.23ms   p(90)=3.52µs  p(95)=4.41µs   p(99.9)=35.85µs
     http_req_connecting............: avg=1.29µs   min=0s       med=0s      max=7.17ms   p(90)=0s      p(95)=0s       p(99.9)=0s     
     http_req_duration..............: avg=21.5ms   min=399.94µs med=19.17ms max=535.81ms p(90)=39.76ms p(95)=46ms     p(99.9)=74.54ms
       { expected_response:true }...: avg=21.5ms   min=399.94µs med=19.17ms max=535.81ms p(90)=39.76ms p(95)=46ms     p(99.9)=74.54ms
     http_req_failed................: 0.00%   ✓ 0           ✗ 138418
     http_req_receiving.............: avg=140.33µs min=21.25µs  med=40.2µs  max=49.58ms  p(90)=97.94µs p(95)=223.38µs p(99.9)=20.4ms 
     http_req_sending...............: avg=102.24µs min=2.65µs   med=7.49µs  max=493.99ms p(90)=18.63µs p(95)=88.24µs  p(99.9)=20.49ms
     http_req_tls_handshaking.......: avg=0s       min=0s       med=0s      max=0s       p(90)=0s      p(95)=0s       p(99.9)=0s     
     http_req_waiting...............: avg=21.26ms  min=349.38µs med=18.97ms max=522.21ms p(90)=39.33ms p(95)=45.5ms   p(99.9)=71.97ms
     http_reqs......................: 138418  2296.072043/s
     iteration_duration.............: avg=21.68ms  min=515.91µs med=19.33ms max=583.04ms p(90)=39.91ms p(95)=46.14ms  p(99.9)=74.88ms
     iterations.....................: 138318  2294.413247/s
     success_rate...................: 100.00% ✓ 138318      ✗ 0     
     vus............................: 50      min=50        max=50  
     vus_max........................: 50      min=50        max=50  
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/a6ca1bd9-75f3-4599-fda1-ba0d1b4bff00/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/5c783bdf-52ed-425d-afb0-b194432b5d00/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: hive-gateway</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 334278      ✗ 0     
     data_received..................: 9.8 GB  162 MB/s
     data_sent......................: 130 MB  2.1 MB/s
     http_req_blocked...............: avg=4.96µs   min=668ns  med=2.49µs  max=9.15ms   p(90)=4.18µs   p(95)=4.99µs   p(99.9)=43.5µs  
     http_req_connecting............: avg=2.04µs   min=0s     med=0s      max=9.1ms    p(90)=0s       p(95)=0s       p(99.9)=0s      
     http_req_duration..............: avg=26.7ms   min=2.25ms med=23.91ms max=534.56ms p(90)=45.48ms  p(95)=52.73ms  p(99.9)=133.26ms
       { expected_response:true }...: avg=26.7ms   min=2.25ms med=23.91ms max=534.56ms p(90)=45.48ms  p(95)=52.73ms  p(99.9)=133.26ms
     http_req_failed................: 0.00%   ✓ 0           ✗ 111526
     http_req_receiving.............: avg=143.94µs min=22.5µs med=48.77µs max=370.59ms p(90)=114.87µs p(95)=256.99µs p(99.9)=19.38ms 
     http_req_sending...............: avg=106.54µs min=2.86µs med=10.36µs max=359.81ms p(90)=24.43µs  p(95)=109.2µs  p(99.9)=19.5ms  
     http_req_tls_handshaking.......: avg=0s       min=0s     med=0s      max=0s       p(90)=0s       p(95)=0s       p(99.9)=0s      
     http_req_waiting...............: avg=26.45ms  min=2.17ms med=23.71ms max=533.48ms p(90)=45.08ms  p(95)=52.24ms  p(99.9)=133.03ms
     http_reqs......................: 111526  1842.287827/s
     iteration_duration.............: avg=26.91ms  min=2.38ms med=24.1ms  max=576.62ms p(90)=45.67ms  p(95)=52.9ms   p(99.9)=133.77ms
     iterations.....................: 111426  1840.635937/s
     success_rate...................: 100.00% ✓ 111426      ✗ 0     
     vus............................: 50      min=50        max=50  
     vus_max........................: 50      min=50        max=50  
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/44bb9a57-b28e-42fa-cccf-51f047ec7d00/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/e8cb1ecb-1ff4-4816-14f8-5316cc7f5900/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: cosmo</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 320556      ✗ 0     
     data_received..................: 9.4 GB  155 MB/s
     data_sent......................: 124 MB  2.1 MB/s
     http_req_blocked...............: avg=5.53µs   min=1.25µs   med=2.7µs   max=10.43ms  p(90)=4.04µs   p(95)=5.27µs   p(99.9)=36.44µs
     http_req_connecting............: avg=2.44µs   min=0s       med=0s      max=10.39ms  p(90)=0s       p(95)=0s       p(99.9)=0s     
     http_req_duration..............: avg=27.84ms  min=547.31µs med=26.6ms  max=531.81ms p(90)=46.47ms  p(95)=51.98ms  p(99.9)=88.88ms
       { expected_response:true }...: avg=27.84ms  min=547.31µs med=26.6ms  max=531.81ms p(90)=46.47ms  p(95)=51.98ms  p(99.9)=88.88ms
     http_req_failed................: 0.00%   ✓ 0           ✗ 106952
     http_req_receiving.............: avg=183.66µs min=25.75µs  med=49.6µs  max=497.49ms p(90)=126.52µs p(95)=281.19µs p(99.9)=23.92ms
     http_req_sending...............: avg=127.96µs min=5.07µs   med=11.17µs max=362.46ms p(90)=30.69µs  p(95)=108.46µs p(99.9)=24.31ms
     http_req_tls_handshaking.......: avg=0s       min=0s       med=0s      max=0s       p(90)=0s       p(95)=0s       p(99.9)=0s     
     http_req_waiting...............: avg=27.53ms  min=492.26µs med=26.33ms max=522.53ms p(90)=46.01ms  p(95)=51.45ms  p(99.9)=78.02ms
     http_reqs......................: 106952  1770.332482/s
     iteration_duration.............: avg=28.07ms  min=720.69µs med=26.8ms  max=569.08ms p(90)=46.68ms  p(95)=52.2ms   p(99.9)=89.5ms 
     iterations.....................: 106852  1768.677223/s
     success_rate...................: 100.00% ✓ 106852      ✗ 0     
     vus............................: 50      min=50        max=50  
     vus_max........................: 50      min=50        max=50  
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/46ae9127-f87b-41ff-5ca4-610e6f7fe900/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/695cfa77-7b51-4a58-a007-6f204e615200/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: apollo-router</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 84972      ✗ 0    
     data_received..................: 2.5 GB  41 MB/s
     data_sent......................: 33 MB   546 kB/s
     http_req_blocked...............: avg=9.76µs   min=1.2µs   med=2.19µs   max=7.98ms   p(90)=3.52µs   p(95)=4.24µs   p(99.9)=3.41ms  
     http_req_connecting............: avg=7.09µs   min=0s      med=0s       max=7.95ms   p(90)=0s       p(95)=0s       p(99.9)=3.38ms  
     http_req_duration..............: avg=105.38ms min=4.35ms  med=104.3ms  max=509.01ms p(90)=133.5ms  p(95)=142.15ms p(99.9)=342.66ms
       { expected_response:true }...: avg=105.38ms min=4.35ms  med=104.3ms  max=509.01ms p(90)=133.5ms  p(95)=142.15ms p(99.9)=342.66ms
     http_req_failed................: 0.00%   ✓ 0          ✗ 28424
     http_req_receiving.............: avg=64.59µs  min=27.05µs med=46.11µs  max=5.93ms   p(90)=98.37µs  p(95)=119.49µs p(99.9)=1.24ms  
     http_req_sending...............: avg=41.81µs  min=5.64µs  med=9.27µs   max=241.92ms p(90)=15.87µs  p(95)=21.45µs  p(99.9)=1.86ms  
     http_req_tls_handshaking.......: avg=0s       min=0s      med=0s       max=0s       p(90)=0s       p(95)=0s       p(99.9)=0s      
     http_req_waiting...............: avg=105.28ms min=4.26ms  med=104.21ms max=508.03ms p(90)=133.39ms p(95)=142.05ms p(99.9)=338.25ms
     http_reqs......................: 28424   469.361341/s
     iteration_duration.............: avg=105.95ms min=15.71ms med=104.55ms max=535.09ms p(90)=133.72ms p(95)=142.37ms p(99.9)=358.45ms
     iterations.....................: 28324   467.710056/s
     success_rate...................: 100.00% ✓ 28324      ✗ 0    
     vus............................: 50      min=50       max=50 
     vus_max........................: 50      min=50       max=50 
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/3c46636f-adf6-4ce4-4028-ba4398bb7c00/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/c09a3b74-372f-4610-1603-3c5eb07d9b00/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: apollo-gateway</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 18330      ✗ 0   
     data_received..................: 545 MB  8.9 MB/s
     data_sent......................: 7.2 MB  118 kB/s
     http_req_blocked...............: avg=53.38µs  min=1.39µs   med=2.99µs   max=12.65ms  p(90)=4.54µs   p(95)=5.22µs   p(99.9)=11.1ms  
     http_req_connecting............: avg=49.77µs  min=0s       med=0s       max=12.61ms  p(90)=0s       p(95)=0s       p(99.9)=11.07ms 
     http_req_duration..............: avg=484.69ms min=8.55ms   med=489.48ms max=891.33ms p(90)=548.82ms p(95)=568.86ms p(99.9)=808.23ms
       { expected_response:true }...: avg=484.69ms min=8.55ms   med=489.48ms max=891.33ms p(90)=548.82ms p(95)=568.86ms p(99.9)=808.23ms
     http_req_failed................: 0.00%   ✓ 0          ✗ 6210
     http_req_receiving.............: avg=83.06µs  min=33.46µs  med=61.16µs  max=79.25ms  p(90)=102.26µs p(95)=119.04µs p(99.9)=626.65µs
     http_req_sending...............: avg=131.72µs min=5.95µs   med=12.26µs  max=215.94ms p(90)=18.21µs  p(95)=21.82µs  p(99.9)=6.11ms  
     http_req_tls_handshaking.......: avg=0s       min=0s       med=0s       max=0s       p(90)=0s       p(95)=0s       p(99.9)=0s      
     http_req_waiting...............: avg=484.47ms min=8.42ms   med=489.36ms max=867.66ms p(90)=548.72ms p(95)=568.78ms p(99.9)=805.89ms
     http_reqs......................: 6210    101.210439/s
     iteration_duration.............: avg=492.89ms min=181.19ms med=490.29ms max=911.41ms p(90)=549.93ms p(95)=569.33ms p(99.9)=849.22ms
     iterations.....................: 6110    99.580642/s
     success_rate...................: 100.00% ✓ 6110       ✗ 0   
     vus............................: 50      min=0        max=50
     vus_max........................: 50      min=50       max=50
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/72ce24ff-5075-44cc-b916-953548c29900/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/7489d3a2-11b3-4033-e6e5-8c366f7a2900/public" alt="HTTP Overview" />


  </details>