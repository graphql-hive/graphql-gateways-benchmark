## Overview for: `constant-vus-over-time`


This scenario runs 4 subgraphs and a GraphQL gateway with Federation spec, and runs a heavy query. It's being executed with a constant amount of VUs over a fixed amount of time. It measure things like memory usage, CPU usage, average RPS. It also includes a summary of the entire execution, and metrics information about HTTP execution times.


This scenario was running 50 VUs over 60s


### Comparison


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/e7e87d37-7a6c-459f-8c6e-9b0ed3896d00/public" alt="Comparison" />


| Gateway                     | RPS ⬇️ |        Requests        |        Duration        | Notes |
| :-------------------------- | :----: | :--------------------: | :--------------------: | :---- |
| hive-gateway                |  2007  | 121338 total, 0 failed |  avg: 25ms, p95: 50ms  | ✅    |
| hive-router                 |  1783  | 107455 total, 0 failed |  avg: 28ms, p95: 53ms  | ✅    |
| cosmo                       |  1767  | 106933 total, 0 failed |  avg: 28ms, p95: 52ms  | ✅    |
| hive-gateway-router-runtime |  1762  | 106651 total, 0 failed |  avg: 28ms, p95: 54ms  | ✅    |
| apollo-router               |  458   | 27755 total, 0 failed  | avg: 108ms, p95: 145ms | ✅    |
| apollo-gateway              |   99   |  6088 total, 0 failed  | avg: 493ms, p95: 576ms | ✅    |



<details>
  <summary>Summary for: hive-gateway</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 363714      ✗ 0     
     data_received..................: 11 GB   176 MB/s
     data_sent......................: 141 MB  2.3 MB/s
     http_req_blocked...............: avg=4.34µs   min=701ns   med=2.03µs  max=10ms     p(90)=3.08µs   p(95)=3.76µs   p(99.9)=44.86µs 
     http_req_connecting............: avg=1.99µs   min=0s      med=0s      max=9.96ms   p(90)=0s       p(95)=0s       p(99.9)=0s      
     http_req_duration..............: avg=24.56ms  min=2.07ms  med=21.7ms  max=438.94ms p(90)=42.54ms  p(95)=49.67ms  p(99.9)=137.35ms
       { expected_response:true }...: avg=24.56ms  min=2.07ms  med=21.7ms  max=438.94ms p(90)=42.54ms  p(95)=49.67ms  p(99.9)=137.35ms
     http_req_failed................: 0.00%   ✓ 0           ✗ 121338
     http_req_receiving.............: avg=138.34µs min=19.69µs med=45.33µs max=63.02ms  p(90)=107.47µs p(95)=215.43µs p(99.9)=20.33ms 
     http_req_sending...............: avg=97.24µs  min=3.48µs  med=9.15µs  max=403.16ms p(90)=19.45µs  p(95)=84.77µs  p(99.9)=16.36ms 
     http_req_tls_handshaking.......: avg=0s       min=0s      med=0s      max=0s       p(90)=0s       p(95)=0s       p(99.9)=0s      
     http_req_waiting...............: avg=24.33ms  min=2.01ms  med=21.51ms max=414.14ms p(90)=42.14ms  p(95)=49.16ms  p(99.9)=134.57ms
     http_reqs......................: 121338  2007.721566/s
     iteration_duration.............: avg=24.74ms  min=2.22ms  med=21.86ms max=440.6ms  p(90)=42.69ms  p(95)=49.82ms  p(99.9)=139.07ms
     iterations.....................: 121238  2006.066914/s
     success_rate...................: 100.00% ✓ 121238      ✗ 0     
     vus............................: 50      min=50        max=50  
     vus_max........................: 50      min=50        max=50  
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/aafce596-71bb-4079-9ca8-370345be7e00/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/d07b11a6-a4ff-4179-2d05-535d93422e00/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: hive-router</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 322065      ✗ 0     
     data_received..................: 9.4 GB  156 MB/s
     data_sent......................: 125 MB  2.1 MB/s
     http_req_blocked...............: avg=5.44µs   min=1.26µs   med=2.61µs  max=10.44ms  p(90)=4.11µs  p(95)=5.32µs   p(99.9)=50.92µs
     http_req_connecting............: avg=2.42µs   min=0s       med=0s      max=10.39ms  p(90)=0s      p(95)=0s       p(99.9)=0s     
     http_req_duration..............: avg=27.7ms   min=706.24µs med=26.08ms max=535.16ms p(90)=46.8ms  p(95)=52.62ms  p(99.9)=87.3ms 
       { expected_response:true }...: avg=27.7ms   min=706.24µs med=26.08ms max=535.16ms p(90)=46.8ms  p(95)=52.62ms  p(99.9)=87.3ms 
     http_req_failed................: 0.00%   ✓ 0           ✗ 107455
     http_req_receiving.............: avg=209.9µs  min=28.03µs  med=61.83µs max=468.54ms p(90)=134.4µs p(95)=284.62µs p(99.9)=25.98ms
     http_req_sending...............: avg=122.53µs min=5.25µs   med=10.93µs max=414.22ms p(90)=29.45µs p(95)=104.53µs p(99.9)=23.56ms
     http_req_tls_handshaking.......: avg=0s       min=0s       med=0s      max=0s       p(90)=0s      p(95)=0s       p(99.9)=0s     
     http_req_waiting...............: avg=27.37ms  min=650.72µs med=25.82ms max=519.65ms p(90)=46.25ms p(95)=51.9ms   p(99.9)=78.64ms
     http_reqs......................: 107455  1783.216161/s
     iteration_duration.............: avg=27.93ms  min=825.35µs med=26.27ms max=563.87ms p(90)=47ms    p(95)=52.82ms  p(99.9)=88.8ms 
     iterations.....................: 107355  1781.55666/s
     success_rate...................: 100.00% ✓ 107355      ✗ 0     
     vus............................: 50      min=50        max=50  
     vus_max........................: 50      min=50        max=50  
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/cba104f5-00b7-4188-f3d3-38a7ddabea00/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/1f9d6a84-28cb-4812-a526-8d233f68cc00/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: cosmo</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 320499      ✗ 0     
     data_received..................: 9.4 GB  155 MB/s
     data_sent......................: 124 MB  2.1 MB/s
     http_req_blocked...............: avg=6.53µs   min=1.16µs   med=2.74µs  max=13.19ms  p(90)=4.09µs   p(95)=5.32µs   p(99.9)=45.44µs
     http_req_connecting............: avg=3.39µs   min=0s       med=0s      max=13.15ms  p(90)=0s       p(95)=0s       p(99.9)=0s     
     http_req_duration..............: avg=27.83ms  min=481.73µs med=26.57ms max=557.43ms p(90)=46.56ms  p(95)=51.93ms  p(99.9)=90.09ms
       { expected_response:true }...: avg=27.83ms  min=481.73µs med=26.57ms max=557.43ms p(90)=46.56ms  p(95)=51.93ms  p(99.9)=90.09ms
     http_req_failed................: 0.00%   ✓ 0           ✗ 106933
     http_req_receiving.............: avg=189.88µs min=25.46µs  med=49.06µs max=82.49ms  p(90)=123.41µs p(95)=279.68µs p(99.9)=24.93ms
     http_req_sending...............: avg=128.75µs min=4.89µs   med=11µs    max=517.24ms p(90)=29.53µs  p(95)=105.86µs p(99.9)=21.83ms
     http_req_tls_handshaking.......: avg=0s       min=0s       med=0s      max=0s       p(90)=0s       p(95)=0s       p(99.9)=0s     
     http_req_waiting...............: avg=27.51ms  min=413.54µs med=26.31ms max=546.51ms p(90)=46.01ms  p(95)=51.28ms  p(99.9)=87.07ms
     http_reqs......................: 106933  1767.685713/s
     iteration_duration.............: avg=28.07ms  min=655.88µs med=26.77ms max=602.97ms p(90)=46.76ms  p(95)=52.13ms  p(99.9)=90.88ms
     iterations.....................: 106833  1766.032636/s
     success_rate...................: 100.00% ✓ 106833      ✗ 0     
     vus............................: 50      min=50        max=50  
     vus_max........................: 50      min=50        max=50  
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/867f793b-29af-48aa-fe72-d195dc9fd200/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/889a5b72-3077-462c-a5cd-4461d467f600/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: hive-gateway-router-runtime</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 319653      ✗ 0     
     data_received..................: 9.4 GB  155 MB/s
     data_sent......................: 124 MB  2.0 MB/s
     http_req_blocked...............: avg=5.78µs   min=971ns   med=2.96µs  max=10.26ms  p(90)=4.54µs   p(95)=5.24µs   p(99.9)=47.43µs 
     http_req_connecting............: avg=2.36µs   min=0s      med=0s      max=10.23ms  p(90)=0s       p(95)=0s       p(99.9)=0s      
     http_req_duration..............: avg=27.91ms  min=1.64ms  med=25.6ms  max=559.17ms p(90)=46.68ms  p(95)=53.72ms  p(99.9)=101.44ms
       { expected_response:true }...: avg=27.91ms  min=1.64ms  med=25.6ms  max=559.17ms p(90)=46.68ms  p(95)=53.72ms  p(99.9)=101.44ms
     http_req_failed................: 0.00%   ✓ 0           ✗ 106651
     http_req_receiving.............: avg=164.22µs min=23.23µs med=53.82µs max=65.85ms  p(90)=121.12µs p(95)=276.48µs p(99.9)=20.3ms  
     http_req_sending...............: avg=128.19µs min=4.3µs   med=11.52µs max=516.66ms p(90)=28.42µs  p(95)=115.52µs p(99.9)=20.41ms 
     http_req_tls_handshaking.......: avg=0s       min=0s      med=0s      max=0s       p(90)=0s       p(95)=0s       p(99.9)=0s      
     http_req_waiting...............: avg=27.62ms  min=1.48ms  med=25.35ms max=558.29ms p(90)=46.21ms  p(95)=53.15ms  p(99.9)=100.22ms
     http_reqs......................: 106651  1762.544641/s
     iteration_duration.............: avg=28.14ms  min=1.86ms  med=25.81ms max=588.19ms p(90)=46.89ms  p(95)=53.95ms  p(99.9)=101.94ms
     iterations.....................: 106551  1760.892013/s
     success_rate...................: 100.00% ✓ 106551      ✗ 0     
     vus............................: 50      min=50        max=50  
     vus_max........................: 50      min=50        max=50  
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/21d4c387-bd13-4e41-a4f6-9b1adedb4400/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/db79333e-a8f6-4f62-28ad-4ed66135e200/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: apollo-router</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 82965      ✗ 0    
     data_received..................: 2.4 GB  40 MB/s
     data_sent......................: 32 MB   533 kB/s
     http_req_blocked...............: avg=10.41µs  min=992ns   med=2.39µs   max=8.27ms   p(90)=3.73µs   p(95)=4.46µs   p(99.9)=3.65ms  
     http_req_connecting............: avg=7.49µs   min=0s      med=0s       max=8.24ms   p(90)=0s       p(95)=0s       p(99.9)=3.63ms  
     http_req_duration..............: avg=107.94ms min=4.4ms   med=106.78ms max=498ms    p(90)=136.27ms p(95)=145.34ms p(99.9)=328.55ms
       { expected_response:true }...: avg=107.94ms min=4.4ms   med=106.78ms max=498ms    p(90)=136.27ms p(95)=145.34ms p(99.9)=328.55ms
     http_req_failed................: 0.00%   ✓ 0          ✗ 27755
     http_req_receiving.............: avg=71.7µs   min=26.36µs med=48.3µs   max=119.12ms p(90)=101.24µs p(95)=123.98µs p(99.9)=974.85µs
     http_req_sending...............: avg=43.67µs  min=4.15µs  med=9.45µs   max=275.46ms p(90)=15.25µs  p(95)=23.49µs  p(99.9)=1.43ms  
     http_req_tls_handshaking.......: avg=0s       min=0s      med=0s       max=0s       p(90)=0s       p(95)=0s       p(99.9)=0s      
     http_req_waiting...............: avg=107.82ms min=4.28ms  med=106.68ms max=484.75ms p(90)=136.13ms p(95)=145.25ms p(99.9)=327.55ms
     http_reqs......................: 27755   458.195575/s
     iteration_duration.............: avg=108.53ms min=29.03ms med=107.03ms max=520.05ms p(90)=136.52ms p(95)=145.6ms  p(99.9)=345.14ms
     iterations.....................: 27655   456.544718/s
     success_rate...................: 100.00% ✓ 27655      ✗ 0    
     vus............................: 50      min=50       max=50 
     vus_max........................: 50      min=50       max=50 
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/028dfd17-abdc-49bd-c036-cef78495d500/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/ef217296-cc86-4ce5-921d-9559455b0900/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: apollo-gateway</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 17964     ✗ 0   
     data_received..................: 535 MB  8.7 MB/s
     data_sent......................: 7.1 MB  116 kB/s
     http_req_blocked...............: avg=57.46µs  min=1.48µs  med=3.16µs   max=13.71ms  p(90)=4.85µs   p(95)=5.55µs   p(99.9)=10.62ms 
     http_req_connecting............: avg=53.74µs  min=0s      med=0s       max=13.67ms  p(90)=0s       p(95)=0s       p(99.9)=10.57ms 
     http_req_duration..............: avg=492.67ms min=8.58ms  med=495.84ms max=1.07s    p(90)=553.36ms p(95)=576.2ms  p(99.9)=982.89ms
       { expected_response:true }...: avg=492.67ms min=8.58ms  med=495.84ms max=1.07s    p(90)=553.36ms p(95)=576.2ms  p(99.9)=982.89ms
     http_req_failed................: 0.00%   ✓ 0         ✗ 6088
     http_req_receiving.............: avg=75.4µs   min=34.39µs med=64.02µs  max=5.09ms   p(90)=110.17µs p(95)=128.49µs p(99.9)=824.89µs
     http_req_sending...............: avg=125.07µs min=6.46µs  med=13.09µs  max=389.86ms p(90)=20.3µs   p(95)=23.79µs  p(99.9)=4.64ms  
     http_req_tls_handshaking.......: avg=0s       min=0s      med=0s       max=0s       p(90)=0s       p(95)=0s       p(99.9)=0s      
     http_req_waiting...............: avg=492.47ms min=8.52ms  med=495.73ms max=1.06s    p(90)=553.17ms p(95)=575.99ms p(99.9)=982.32ms
     http_reqs......................: 6088    99.375964/s
     iteration_duration.............: avg=502.14ms min=48.7ms  med=496.76ms max=1.15s    p(90)=554.89ms p(95)=579.63ms p(99.9)=1.13s   
     iterations.....................: 5988    97.743638/s
     success_rate...................: 100.00% ✓ 5988      ✗ 0   
     vus............................: 50      min=50      max=50
     vus_max........................: 50      min=50      max=50
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/99a8df8e-fb11-49b1-509a-cee427a1f500/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/59bd7bed-1068-4f34-96a5-9a528a47fc00/public" alt="HTTP Overview" />


  </details>