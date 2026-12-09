## Overview for: `ramping-vus`


This scenario runs 4 subgraphs and a GraphQL gateway with Federation spec, and runs a heavy query. We are running a heavy load of concurrent VUs to measure response time and other stats, during stress. It measure things like memory usage, CPU usage, response times. It also includes a summary of the entire execution, and metrics information about HTTP execution times.


This scenario was running 500 VUs over 60s


### Comparison


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/b4faa0f1-a4cd-4043-9c0a-c62fc5525c00/public" alt="Comparison" />


| Gateway                     | RPS ⬇️ |        Requests        |         Duration         | Notes                           |
| :-------------------------- | :----: | :--------------------: | :----------------------: | :------------------------------ |
| cosmo                       |  2826  | 175124 total, 0 failed |  avg: 80ms, p95: 195ms   | ✅                              |
| hive-router                 |  2308  | 143154 total, 0 failed |  avg: 97ms, p95: 219ms   | ✅                              |
| hive-gateway-router-runtime |  1792  | 116142 total, 0 failed |  avg: 120ms, p95: 271ms  | ✅                              |
| hive-gateway                |  1531  | 105413 total, 0 failed |  avg: 132ms, p95: 283ms  | ✅                              |
| grafbase                    |  1318  | 84268 total, 0 failed  |  avg: 165ms, p95: 361ms  | ✅                              |
| apollo-router               |  382   | 25668 total, 0 failed  | avg: 549ms, p95: 1291ms  | ❌ 19 unexpected GraphQL errors |
| apollo-gateway              |  138   |  9742 total, 0 failed  | avg: 1307ms, p95: 2586ms | ✅                              |



<details>
  <summary>Summary for: cosmo</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 522372      ✗ 0     
     data_received..................: 15 GB   248 MB/s
     data_sent......................: 204 MB  3.3 MB/s
     http_req_blocked...............: avg=257.41µs min=391ns    med=1.43µs  max=272.83ms p(90)=2.82µs   p(95)=3.52µs   p(99.9)=108.39ms
     http_req_connecting............: avg=254.01µs min=0s       med=0s      max=272.77ms p(90)=0s       p(95)=0s       p(99.9)=108.16ms
     http_req_duration..............: avg=79.55ms  min=269.59µs med=74.15ms max=327.13ms p(90)=162.43ms p(95)=195.08ms p(99.9)=274.69ms
       { expected_response:true }...: avg=79.55ms  min=269.59µs med=74.15ms max=327.13ms p(90)=162.43ms p(95)=195.08ms p(99.9)=274.69ms
     http_req_failed................: 0.00%   ✓ 0           ✗ 175124
     http_req_receiving.............: avg=359.86µs min=9.2µs    med=27.5µs  max=121.16ms p(90)=111.07µs p(95)=268.41µs p(99.9)=51.59ms 
     http_req_sending...............: avg=210.25µs min=1.64µs   med=5.85µs  max=113.48ms p(90)=13.03µs  p(95)=77.39µs  p(99.9)=45.2ms  
     http_req_tls_handshaking.......: avg=0s       min=0s       med=0s      max=0s       p(90)=0s       p(95)=0s       p(99.9)=0s      
     http_req_waiting...............: avg=78.98ms  min=257.91µs med=73.58ms max=299.71ms p(90)=161.04ms p(95)=193.92ms p(99.9)=273.7ms 
     http_reqs......................: 175124  2826.675639/s
     iteration_duration.............: avg=80.39ms  min=330.23µs med=74.81ms max=455.63ms p(90)=163.67ms p(95)=196.51ms p(99.9)=283.11ms
     iterations.....................: 174124  2810.534644/s
     success_rate...................: 100.00% ✓ 174124      ✗ 0     
     vus............................: 54      min=0         max=499 
     vus_max........................: 500     min=500       max=500 
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/5e3482fb-fa5b-483d-4326-3d22c98ac000/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/33df217e-2b83-4068-2f33-c12f3273e000/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: hive-router</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 426462      ✗ 0     
     data_received..................: 13 GB   203 MB/s
     data_sent......................: 167 MB  2.7 MB/s
     http_req_blocked...............: avg=365.4µs  min=781ns    med=1.9µs   max=307.74ms p(90)=3µs      p(95)=3.82µs   p(99.9)=137.09ms
     http_req_connecting............: avg=361.8µs  min=0s       med=0s      max=307.63ms p(90)=0s       p(95)=0s       p(99.9)=136.87ms
     http_req_duration..............: avg=97.29ms  min=250.11µs med=94.1ms  max=346.36ms p(90)=185.04ms p(95)=219.38ms p(99.9)=298.66ms
       { expected_response:true }...: avg=97.29ms  min=250.11µs med=94.1ms  max=346.36ms p(90)=185.04ms p(95)=219.38ms p(99.9)=298.66ms
     http_req_failed................: 0.00%   ✓ 0           ✗ 143154
     http_req_receiving.............: avg=468.09µs min=17.06µs  med=45.2µs  max=190.94ms p(90)=97.2µs   p(95)=265.86µs p(99.9)=61.87ms 
     http_req_sending...............: avg=304.07µs min=2.98µs   med=8.15µs  max=117.53ms p(90)=14.82µs  p(95)=69.7µs   p(99.9)=56.16ms 
     http_req_tls_handshaking.......: avg=0s       min=0s       med=0s      max=0s       p(90)=0s       p(95)=0s       p(99.9)=0s      
     http_req_waiting...............: avg=96.52ms  min=187.74µs med=93.35ms max=333.25ms p(90)=183.44ms p(95)=217.65ms p(99.9)=293.38ms
     http_reqs......................: 143154  2308.907314/s
     iteration_duration.............: avg=98.5ms   min=378.5µs  med=95ms    max=599.91ms p(90)=186.72ms p(95)=221.34ms p(99.9)=318.05ms
     iterations.....................: 142154  2292.778478/s
     success_rate...................: 100.00% ✓ 142154      ✗ 0     
     vus............................: 54      min=0         max=498 
     vus_max........................: 500     min=500       max=500 
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/dae642da-2f20-4a90-8853-9809892da400/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/c9a9c1a9-2b98-4d9a-3ab2-e1ee60f21f00/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: hive-gateway-router-runtime</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 345426      ✗ 0     
     data_received..................: 10 GB   157 MB/s
     data_sent......................: 135 MB  2.1 MB/s
     http_req_blocked...............: avg=478.9µs  min=751ns   med=2.52µs   max=374.85ms p(90)=4.16µs   p(95)=5.13µs   p(99.9)=159.83ms
     http_req_connecting............: avg=474.85µs min=0s      med=0s       max=374.79ms p(90)=0s       p(95)=0s       p(99.9)=159.76ms
     http_req_duration..............: avg=119.9ms  min=2.07ms  med=110.62ms max=480.7ms  p(90)=227.86ms p(95)=270.63ms p(99.9)=382.46ms
       { expected_response:true }...: avg=119.9ms  min=2.07ms  med=110.62ms max=480.7ms  p(90)=227.86ms p(95)=270.63ms p(99.9)=382.46ms
     http_req_failed................: 0.00%   ✓ 0           ✗ 116142
     http_req_receiving.............: avg=560.95µs min=24.08µs med=51.92µs  max=155.23ms p(90)=121.74µs p(95)=334.35µs p(99.9)=72.87ms 
     http_req_sending...............: avg=403µs    min=3.81µs  med=9.98µs   max=192.27ms p(90)=21.22µs  p(95)=95.11µs  p(99.9)=68.48ms 
     http_req_tls_handshaking.......: avg=0s       min=0s      med=0s       max=0s       p(90)=0s       p(95)=0s       p(99.9)=0s      
     http_req_waiting...............: avg=118.93ms min=2.01ms  med=109.58ms max=480.62ms p(90)=226.28ms p(95)=268.71ms p(99.9)=373.14ms
     http_reqs......................: 116142  1792.230931/s
     iteration_duration.............: avg=121.64ms min=2.25ms  med=111.84ms max=778.62ms p(90)=229.9ms  p(95)=273.28ms p(99.9)=423.36ms
     iterations.....................: 115142  1776.799555/s
     success_rate...................: 100.00% ✓ 115142      ✗ 0     
     vus............................: 92      min=0         max=500 
     vus_max........................: 500     min=500       max=500 
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/8dbc38ff-d560-49d9-b992-feeac39bb300/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/f1283dec-bd9e-42d3-b4c8-b1cd1fc78800/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: hive-gateway</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 313239      ✗ 0     
     data_received..................: 9.3 GB  135 MB/s
     data_sent......................: 123 MB  1.8 MB/s
     http_req_blocked...............: avg=499.97µs min=761ns   med=2.23µs   max=335.25ms p(90)=3.86µs   p(95)=5.07µs   p(99.9)=161.28ms
     http_req_connecting............: avg=495.81µs min=0s      med=0s       max=335.15ms p(90)=0s       p(95)=0s       p(99.9)=161.2ms 
     http_req_duration..............: avg=132.18ms min=6.62ms  med=124.42ms max=527.62ms p(90)=242.06ms p(95)=282.63ms p(99.9)=404.59ms
       { expected_response:true }...: avg=132.18ms min=6.62ms  med=124.42ms max=527.62ms p(90)=242.06ms p(95)=282.63ms p(99.9)=404.59ms
     http_req_failed................: 0.00%   ✓ 0           ✗ 105413
     http_req_receiving.............: avg=609.07µs min=23.27µs med=50.38µs  max=343.11ms p(90)=153.78µs p(95)=347.83µs p(99.9)=77.08ms 
     http_req_sending...............: avg=415.32µs min=3.74µs  med=9.14µs   max=133.57ms p(90)=27.85µs  p(95)=100.66µs p(99.9)=70.02ms 
     http_req_tls_handshaking.......: avg=0s       min=0s      med=0s       max=0s       p(90)=0s       p(95)=0s       p(99.9)=0s      
     http_req_waiting...............: avg=131.16ms min=6.56ms  med=123.42ms max=476.2ms  p(90)=240ms    p(95)=280.47ms p(99.9)=399.79ms
     http_reqs......................: 105413  1531.637153/s
     iteration_duration.............: avg=134.17ms min=7.03ms  med=125.68ms max=709.14ms p(90)=244.55ms p(95)=285.36ms p(99.9)=445.31ms
     iterations.....................: 104413  1517.107283/s
     success_rate...................: 100.00% ✓ 104413      ✗ 0     
     vus............................: 97      min=0         max=500 
     vus_max........................: 500     min=500       max=500 
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/9b0357e7-94f6-4769-9ebb-927d53ba9700/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/499a75b7-f834-4bf5-d98b-f3076bbf0e00/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: grafbase</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 249804      ✗ 0    
     data_received..................: 7.4 GB  116 MB/s
     data_sent......................: 98 MB   1.5 MB/s
     http_req_blocked...............: avg=910.66µs min=1.27µs  med=3.17µs   max=566.89ms p(90)=5.31µs   p(95)=8.22µs   p(99.9)=251.41ms
     http_req_connecting............: avg=900.77µs min=0s      med=0s       max=566.82ms p(90)=0s       p(95)=0s       p(99.9)=250.88ms
     http_req_duration..............: avg=164.89ms min=2.76ms  med=157.74ms max=571.74ms p(90)=308.42ms p(95)=361.33ms p(99.9)=492.07ms
       { expected_response:true }...: avg=164.89ms min=2.76ms  med=157.74ms max=571.74ms p(90)=308.42ms p(95)=361.33ms p(99.9)=492.07ms
     http_req_failed................: 0.00%   ✓ 0           ✗ 84268
     http_req_receiving.............: avg=791.91µs min=31.68µs med=67.98µs  max=170.57ms p(90)=160.64µs p(95)=450.76µs p(99.9)=95.46ms 
     http_req_sending...............: avg=735.6µs  min=6.1µs   med=12.7µs   max=340.36ms p(90)=32.83µs  p(95)=135.8µs  p(99.9)=94.83ms 
     http_req_tls_handshaking.......: avg=0s       min=0s      med=0s       max=0s       p(90)=0s       p(95)=0s       p(99.9)=0s      
     http_req_waiting...............: avg=163.36ms min=2.67ms  med=155.99ms max=523.39ms p(90)=305.62ms p(95)=358.26ms p(99.9)=479.82ms
     http_reqs......................: 84268   1318.7665/s
     iteration_duration.............: avg=168.35ms min=3.56ms  med=160.33ms max=1.03s    p(90)=312.96ms p(95)=366.81ms p(99.9)=649.73ms
     iterations.....................: 83268   1303.116828/s
     success_rate...................: 100.00% ✓ 83268       ✗ 0    
     vus............................: 55      min=0         max=499
     vus_max........................: 500     min=500       max=500
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/344de9df-3759-44f9-587f-b44ca5314400/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/41e74657-b265-4824-7c83-7d0410108400/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: apollo-router</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✗ no graphql errors
      ↳  99% — ✓ 24649 / ✗ 19
     ✓ valid response structure

     checks.........................: 99.97% ✓ 73984      ✗ 19   
     data_received..................: 2.3 GB 34 MB/s
     data_sent......................: 30 MB  446 kB/s
     http_req_blocked...............: avg=89.45µs  min=1.19µs med=3.12µs   max=65.76ms p(90)=4.71µs  p(95)=5.95µs   p(99.9)=31.32ms
     http_req_connecting............: avg=84.47µs  min=0s     med=0s       max=65.56ms p(90)=0s      p(95)=0s       p(99.9)=31.24ms
     http_req_duration..............: avg=549.16ms min=6.03ms med=492.88ms max=2.32s   p(90)=1.15s   p(95)=1.29s    p(99.9)=1.83s  
       { expected_response:true }...: avg=549.16ms min=6.03ms med=492.88ms max=2.32s   p(90)=1.15s   p(95)=1.29s    p(99.9)=1.83s  
     http_req_failed................: 0.00%  ✓ 0          ✗ 25668
     http_req_receiving.............: avg=119.89µs min=28.6µs med=62.05µs  max=50.46ms p(90)=98.86µs p(95)=140.64µs p(99.9)=10.87ms
     http_req_sending...............: avg=110.06µs min=3.39µs med=12.43µs  max=68.72ms p(90)=19.73µs p(95)=66.03µs  p(99.9)=24.35ms
     http_req_tls_handshaking.......: avg=0s       min=0s     med=0s       max=0s      p(90)=0s      p(95)=0s       p(99.9)=0s     
     http_req_waiting...............: avg=548.93ms min=5.97ms med=492.36ms max=2.32s   p(90)=1.15s   p(95)=1.29s    p(99.9)=1.83s  
     http_reqs......................: 25668  382.013685/s
     iteration_duration.............: avg=571.73ms min=6.55ms med=522.94ms max=2.32s   p(90)=1.15s   p(95)=1.3s     p(99.9)=1.84s  
     iterations.....................: 24667  367.115925/s
     success_rate...................: 99.92% ✓ 24648      ✗ 19   
     vus............................: 72     min=0        max=495
     vus_max........................: 500    min=500      max=500
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/46b79f0b-fe2c-4df1-d18c-31f02bfe6c00/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/0df6b684-d31c-482d-be7e-8f2cb2832500/public" alt="HTTP Overview" />


  </details>

<details>
  <summary>Summary for: apollo-gateway</summary>

  **K6 Output**




```
     ✓ response code was 200
     ✓ no graphql errors
     ✓ valid response structure

     checks.........................: 100.00% ✓ 26226      ✗ 0    
     data_received..................: 856 MB  12 MB/s
     data_sent......................: 12 MB   166 kB/s
     http_req_blocked...............: avg=30.93µs min=795ns   med=3.32µs  max=22.07ms p(90)=4.71µs  p(95)=7.32µs   p(99.9)=7.57ms
     http_req_connecting............: avg=25.46µs min=0s      med=0s      max=22.02ms p(90)=0s      p(95)=0s       p(99.9)=7.51ms
     http_req_duration..............: avg=1.3s    min=8.14ms  med=1.32s   max=17.97s  p(90)=2.29s   p(95)=2.58s    p(99.9)=16.02s
       { expected_response:true }...: avg=1.3s    min=8.14ms  med=1.32s   max=17.97s  p(90)=2.29s   p(95)=2.58s    p(99.9)=16.02s
     http_req_failed................: 0.00%   ✓ 0          ✗ 9742 
     http_req_receiving.............: avg=77.53µs min=26.47µs med=66.44µs max=3.65ms  p(90)=99.25µs p(95)=115.25µs p(99.9)=1.06ms
     http_req_sending...............: avg=30.54µs min=3.75µs  med=13.37µs max=10.68ms p(90)=18.93µs p(95)=33.32µs  p(99.9)=4.3ms 
     http_req_tls_handshaking.......: avg=0s      min=0s      med=0s      max=0s      p(90)=0s      p(95)=0s       p(99.9)=0s    
     http_req_waiting...............: avg=1.3s    min=8.05ms  med=1.32s   max=17.97s  p(90)=2.29s   p(95)=2.58s    p(99.9)=16.02s
     http_reqs......................: 9742    138.597093/s
     iteration_duration.............: avg=1.45s   min=8.96ms  med=1.43s   max=17.98s  p(90)=2.32s   p(95)=2.68s    p(99.9)=16.15s
     iterations.....................: 8742    124.370333/s
     success_rate...................: 100.00% ✓ 8742       ✗ 0    
     vus............................: 91      min=0        max=500
     vus_max........................: 500     min=500      max=500
```


**Performance Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/143b08c1-cbfb-4e5b-03b9-b8bdc8229200/public" alt="Performance Overview" />




**HTTP Overview**


<img src="https://imagedelivery.net/KYe9TScr4TldYHA48pczVg/a7893c92-f2e3-4e98-4b2e-175536fec600/public" alt="HTTP Overview" />


  </details>