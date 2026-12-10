## Overview for: `constant-vus-over-time`


This scenario runs 4 subgraphs and a GraphQL gateway with Federation spec, and runs a heavy query. It's being executed with a constant amount of VUs over a fixed amount of time. It measure things like memory usage, CPU usage, average RPS. It also includes a summary of the entire execution, and metrics information about HTTP execution times.


This scenario was running 50 VUs over 60s


### Comparison


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/1051f724-4b96-49d9-351e-0ef7c89dae00/public" alt="Comparison" />


| Gateway                     | RPS ⬇️ |        Requests        |        Duration        | Notes |
| :-------------------------- | :----: | :--------------------: | :--------------------: | :---- |
| hive-router                 |  2386  | 143659 total, 0 failed |  avg: 21ms, p95: 45ms  | ✅    |
| grafbase                    |  1839  | 110950 total, 0 failed |  avg: 27ms, p95: 50ms  | ✅    |
| cosmo                       |  1783  | 107658 total, 0 failed |  avg: 28ms, p95: 53ms  | ✅    |
| hive-gateway                |  1674  | 101950 total, 0 failed |  avg: 29ms, p95: 56ms  | ✅    |
| hive-gateway-router-runtime |  1541  | 93325 total, 0 failed  |  avg: 32ms, p95: 58ms  | ✅    |
| apollo-router               |  354   | 21570 total, 0 failed  | avg: 139ms, p95: 182ms | ✅    |
| apollo-gateway              |  140   |  8561 total, 0 failed  | avg: 352ms, p95: 409ms | ✅    |



<details>
  <summary>Summary for: hive-router</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 430677      ✗ 0     
     data_received..................: 13 GB   209 MB/s
     data_sent......................: 167 MB  2.8 MB/s
     http_req_blocked...............: avg=3.44µs   min=731ns    med=1.8µs   max=8.33ms   p(90)=2.78µs  p(95)=3.4µs    p(99.9)=28.66µs
     http_req_connecting............: avg=1.37µs   min=0s       med=0s      max=8.3ms    p(90)=0s      p(95)=0s       p(99.9)=0s     
     http_req_duration..............: avg=20.74ms  min=351.37µs med=18.21ms max=420.27ms p(90)=39.03ms p(95)=45.22ms  p(99.9)=73.46ms
       { expected_response:true }...: avg=20.74ms  min=351.37µs med=18.21ms max=420.27ms p(90)=39.03ms p(95)=45.22ms  p(99.9)=73.46ms
     http_req_failed................: 0.00%   ✓ 0           ✗ 143659
     http_req_receiving.............: avg=130.94µs min=17.85µs  med=36.83µs max=55.48ms  p(90)=92.29µs p(95)=182.46µs p(99.9)=19.83ms
     http_req_sending...............: avg=85.68µs  min=3.02µs   med=7.56µs  max=397.38ms p(90)=14.16µs p(95)=69.59µs  p(99.9)=16.08ms
     http_req_tls_handshaking.......: avg=0s       min=0s       med=0s      max=0s       p(90)=0s      p(95)=0s       p(99.9)=0s     
     http_req_waiting...............: avg=20.52ms  min=308.3µs  med=18.03ms max=400.48ms p(90)=38.69ms p(95)=44.85ms  p(99.9)=67.61ms
     http_reqs......................: 143659  2386.154336/s
     iteration_duration.............: avg=20.89ms  min=485.64µs med=18.35ms max=429.87ms p(90)=39.18ms p(95)=45.36ms  p(99.9)=73.9ms 
     iterations.....................: 143559  2384.493351/s
     success_rate...................: 100.00% ✓ 143559      ✗ 0     
     vus............................: 50      min=50        max=50  
     vus_max........................: 50      min=50        max=50  
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/76d9c9e0-d790-45c3-fa30-68a9cd0fe600/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/0c770787-7ada-4dce-1957-06b2405e0900/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: grafbase</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 332550      ✗ 0     
     data_received..................: 9.7 GB  162 MB/s
     data_sent......................: 129 MB  2.1 MB/s
     http_req_blocked...............: avg=4.47µs   min=721ns   med=2.17µs  max=8.38ms   p(90)=3.16µs   p(95)=3.87µs  p(99.9)=41.22µs
     http_req_connecting............: avg=1.88µs   min=0s      med=0s      max=8.34ms   p(90)=0s       p(95)=0s      p(99.9)=0s     
     http_req_duration..............: avg=26.86ms  min=2.32ms  med=23.69ms max=415.78ms p(90)=43.7ms   p(95)=50.4ms  p(99.9)=88.62ms
       { expected_response:true }...: avg=26.86ms  min=2.32ms  med=23.69ms max=415.78ms p(90)=43.7ms   p(95)=50.4ms  p(99.9)=88.62ms
     http_req_failed................: 0.00%   ✓ 0           ✗ 110950
     http_req_receiving.............: avg=127.75µs min=21.38µs med=43.69µs max=50.65ms  p(90)=107.21µs p(95)=218.2µs p(99.9)=19.16ms
     http_req_sending...............: avg=94.63µs  min=3.38µs  med=8.99µs  max=384.9ms  p(90)=23.18µs  p(95)=86.31µs p(99.9)=17.83ms
     http_req_tls_handshaking.......: avg=0s       min=0s      med=0s      max=0s       p(90)=0s       p(95)=0s      p(99.9)=0s     
     http_req_waiting...............: avg=26.64ms  min=2.24ms  med=23.5ms  max=414.87ms p(90)=43.35ms  p(95)=49.97ms p(99.9)=85.13ms
     http_reqs......................: 110950  1839.597223/s
     iteration_duration.............: avg=27.05ms  min=5.31ms  med=23.86ms max=445.53ms p(90)=43.86ms  p(95)=50.57ms p(99.9)=88.78ms
     iterations.....................: 110850  1837.939181/s
     success_rate...................: 100.00% ✓ 110850      ✗ 0     
     vus............................: 50      min=50        max=50  
     vus_max........................: 50      min=50        max=50  
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/f06a91cd-17f2-4a74-d366-c47227f40a00/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/28d13ba0-2034-45c4-ef61-8242acf53a00/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: cosmo</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 322674      ✗ 0     
     data_received..................: 9.4 GB  157 MB/s
     data_sent......................: 125 MB  2.1 MB/s
     http_req_blocked...............: avg=5.26µs   min=911ns    med=2.52µs  max=10.09ms  p(90)=3.78µs   p(95)=4.82µs   p(99.9)=54.12µs
     http_req_connecting............: avg=2.34µs   min=0s       med=0s      max=10.05ms  p(90)=0s       p(95)=0s       p(99.9)=0s     
     http_req_duration..............: avg=27.66ms  min=363.66µs med=26.25ms max=503.16ms p(90)=46.89ms  p(95)=52.62ms  p(99.9)=86.74ms
       { expected_response:true }...: avg=27.66ms  min=363.66µs med=26.25ms max=503.16ms p(90)=46.89ms  p(95)=52.62ms  p(99.9)=86.74ms
     http_req_failed................: 0.00%   ✓ 0           ✗ 107658
     http_req_receiving.............: avg=173.1µs  min=21.73µs  med=45.23µs max=55.58ms  p(90)=121.42µs p(95)=258.28µs p(99.9)=23.76ms
     http_req_sending...............: avg=126.11µs min=3.54µs   med=10.53µs max=319.24ms p(90)=24.31µs  p(95)=104.95µs p(99.9)=24.34ms
     http_req_tls_handshaking.......: avg=0s       min=0s       med=0s      max=0s       p(90)=0s       p(95)=0s       p(99.9)=0s     
     http_req_waiting...............: avg=27.36ms  min=318.09µs med=26.03ms max=502.17ms p(90)=46.38ms  p(95)=52.07ms  p(99.9)=81.24ms
     http_reqs......................: 107658  1783.285766/s
     iteration_duration.............: avg=27.88ms  min=521.13µs med=26.44ms max=559.57ms p(90)=47.09ms  p(95)=52.82ms  p(99.9)=88.17ms
     iterations.....................: 107558  1781.62933/s
     success_rate...................: 100.00% ✓ 107558      ✗ 0     
     vus............................: 50      min=50        max=50  
     vus_max........................: 50      min=50        max=50  
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/1b97ec75-6f81-4dc0-3724-492fcc8bc200/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/9061033e-38fe-4999-cbd6-1bc959b76300/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: hive-gateway</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 305550      ✗ 0     
     data_received..................: 9.0 GB  147 MB/s
     data_sent......................: 119 MB  1.9 MB/s
     http_req_blocked...............: avg=5.21µs  min=721ns   med=2.32µs  max=9.95ms   p(90)=3.65µs   p(95)=4.56µs   p(99.9)=47.68µs 
     http_req_connecting............: avg=2.43µs  min=0s      med=0s      max=9.91ms   p(90)=0s       p(95)=0s       p(99.9)=0s      
     http_req_duration..............: avg=29.24ms min=5.13ms  med=26.02ms max=482.7ms  p(90)=47.24ms  p(95)=55.62ms  p(99.9)=163.84ms
       { expected_response:true }...: avg=29.24ms min=5.13ms  med=26.02ms max=482.7ms  p(90)=47.24ms  p(95)=55.62ms  p(99.9)=163.84ms
     http_req_failed................: 0.00%   ✓ 0           ✗ 101950
     http_req_receiving.............: avg=118.1µs min=20.94µs med=44.42µs max=60.61ms  p(90)=109.03µs p(95)=222.99µs p(99.9)=17.21ms 
     http_req_sending...............: avg=83.65µs min=3.49µs  med=9.19µs  max=231.7ms  p(90)=23.09µs  p(95)=91.51µs  p(99.9)=14.67ms 
     http_req_tls_handshaking.......: avg=0s      min=0s      med=0s      max=0s       p(90)=0s       p(95)=0s       p(99.9)=0s      
     http_req_waiting...............: avg=29.04ms min=5.09ms  med=25.85ms max=481.84ms p(90)=46.94ms  p(95)=55.18ms  p(99.9)=163.37ms
     http_reqs......................: 101950  1674.640493/s
     iteration_duration.............: avg=29.45ms min=5.27ms  med=26.19ms max=523.32ms p(90)=47.41ms  p(95)=55.78ms  p(99.9)=165.88ms
     iterations.....................: 101850  1672.997884/s
     success_rate...................: 100.00% ✓ 101850      ✗ 0     
     vus............................: 50      min=50        max=50  
     vus_max........................: 50      min=50        max=50  
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/d11f4221-a825-4b0b-5642-b9ec1d07df00/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/ad2f1b47-6772-4ef2-958c-1e032f337700/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: hive-gateway-router-runtime</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 279675      ✗ 0    
     data_received..................: 8.2 GB  135 MB/s
     data_sent......................: 109 MB  1.8 MB/s
     http_req_blocked...............: avg=6.77µs   min=1.18µs  med=3.04µs  max=12.54ms  p(90)=4.37µs   p(95)=5.21µs   p(99.9)=61.79µs 
     http_req_connecting............: avg=3.32µs   min=0s      med=0s      max=12.5ms   p(90)=0s       p(95)=0s       p(99.9)=0s      
     http_req_duration..............: avg=31.91ms  min=2.44ms  med=29.78ms max=565.24ms p(90)=50.95ms  p(95)=58.35ms  p(99.9)=140.54ms
       { expected_response:true }...: avg=31.91ms  min=2.44ms  med=29.78ms max=565.24ms p(90)=50.95ms  p(95)=58.35ms  p(99.9)=140.54ms
     http_req_failed................: 0.00%   ✓ 0           ✗ 93325
     http_req_receiving.............: avg=196.69µs min=28.11µs med=60.1µs  max=55.8ms   p(90)=142.47µs p(95)=302.62µs p(99.9)=25.37ms 
     http_req_sending...............: avg=137.9µs  min=5.21µs  med=12.08µs max=500.49ms p(90)=35.7µs   p(95)=119.89µs p(99.9)=25.54ms 
     http_req_tls_handshaking.......: avg=0s       min=0s      med=0s      max=0s       p(90)=0s       p(95)=0s       p(99.9)=0s      
     http_req_waiting...............: avg=31.58ms  min=2.37ms  med=29.53ms max=534.32ms p(90)=50.41ms  p(95)=57.61ms  p(99.9)=139.64ms
     http_reqs......................: 93325   1541.724276/s
     iteration_duration.............: avg=32.16ms  min=2.61ms  med=30ms    max=583.97ms p(90)=51.17ms  p(95)=58.57ms  p(99.9)=149.39ms
     iterations.....................: 93225   1540.072281/s
     success_rate...................: 100.00% ✓ 93225       ✗ 0    
     vus............................: 50      min=50        max=50 
     vus_max........................: 50      min=50        max=50 
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/3a44f81f-2636-496c-2513-165c5e286300/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/278bfdab-1fc9-4c1a-0812-22f926ae4700/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: apollo-router</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 64410      ✗ 0    
     data_received..................: 1.9 GB  31 MB/s
     data_sent......................: 25 MB   412 kB/s
     http_req_blocked...............: avg=15.4µs   min=1.63µs  med=2.89µs   max=10.37ms  p(90)=4.29µs   p(95)=5µs      p(99.9)=5.81ms  
     http_req_connecting............: avg=11.97µs  min=0s      med=0s       max=10.32ms  p(90)=0s       p(95)=0s       p(99.9)=5.79ms  
     http_req_duration..............: avg=138.99ms min=6.24ms  med=137.73ms max=645.69ms p(90)=171.91ms p(95)=182.35ms p(99.9)=491.04ms
       { expected_response:true }...: avg=138.99ms min=6.24ms  med=137.73ms max=645.69ms p(90)=171.91ms p(95)=182.35ms p(99.9)=491.04ms
     http_req_failed................: 0.00%   ✓ 0          ✗ 21570
     http_req_receiving.............: avg=88.69µs  min=33.83µs med=56.37µs  max=154.62ms p(90)=116.93µs p(95)=143.34µs p(99.9)=1.79ms  
     http_req_sending...............: avg=69.51µs  min=7.11µs  med=11.64µs  max=426.98ms p(90)=18.54µs  p(95)=30.04µs  p(99.9)=2.27ms  
     http_req_tls_handshaking.......: avg=0s       min=0s      med=0s       max=0s       p(90)=0s       p(95)=0s       p(99.9)=0s      
     http_req_waiting...............: avg=138.84ms min=6.16ms  med=137.62ms max=627.96ms p(90)=171.74ms p(95)=182.22ms p(99.9)=485ms   
     http_reqs......................: 21570   354.61199/s
     iteration_duration.............: avg=139.92ms min=28.45ms med=138.12ms max=724.99ms p(90)=172.24ms p(95)=182.61ms p(99.9)=503.71ms
     iterations.....................: 21470   352.967984/s
     success_rate...................: 100.00% ✓ 21470      ✗ 0    
     vus............................: 50      min=50       max=50 
     vus_max........................: 50      min=50       max=50 
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/7543661c-2379-419d-6c03-8b9f202e8b00/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/a2fdc8dc-55e1-46f7-f23d-2aafddfea000/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: apollo-gateway</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 25383      ✗ 0   
     data_received..................: 752 MB  12 MB/s
     data_sent......................: 10 MB   163 kB/s
     http_req_blocked...............: avg=23.48µs  min=611ns    med=2.65µs   max=7.41ms   p(90)=4.75µs   p(95)=5.56µs   p(99.9)=5.81ms  
     http_req_connecting............: avg=20.44µs  min=0s       med=0s       max=7.29ms   p(90)=0s       p(95)=0s       p(99.9)=5.75ms  
     http_req_duration..............: avg=351.66ms min=5.69ms   med=352.36ms max=694.06ms p(90)=393.89ms p(95)=408.72ms p(99.9)=624.69ms
       { expected_response:true }...: avg=351.66ms min=5.69ms   med=352.36ms max=694.06ms p(90)=393.89ms p(95)=408.72ms p(99.9)=624.69ms
     http_req_failed................: 0.00%   ✓ 0          ✗ 8561
     http_req_receiving.............: avg=57.25µs  min=15.99µs  med=47.43µs  max=9.78ms   p(90)=94.51µs  p(95)=111.82µs p(99.9)=255.16µs
     http_req_sending...............: avg=88.99µs  min=2.99µs   med=10.5µs   max=192.57ms p(90)=20.27µs  p(95)=24.36µs  p(99.9)=8.04ms  
     http_req_tls_handshaking.......: avg=0s       min=0s       med=0s       max=0s       p(90)=0s       p(95)=0s       p(99.9)=0s      
     http_req_waiting...............: avg=351.51ms min=5.63ms   med=352.27ms max=685.66ms p(90)=393.76ms p(95)=408.62ms p(99.9)=617.19ms
     http_reqs......................: 8561    140.353214/s
     iteration_duration.............: avg=356.05ms min=145.37ms med=352.79ms max=752.54ms p(90)=394.61ms p(95)=409.37ms p(99.9)=659.55ms
     iterations.....................: 8461    138.713765/s
     success_rate...................: 100.00% ✓ 8461       ✗ 0   
     vus............................: 7       min=7        max=50
     vus_max........................: 50      min=50       max=50
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/22875f34-b39b-4a87-d640-adc071fa9f00/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/b279b985-102c-4b03-737b-45364896ea00/public" alt="HTTP Overview" />


  </details>