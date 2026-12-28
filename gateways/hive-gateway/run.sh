#!/usr/bin/env bash
# Hive Gateway 3 logs every request at `info`. Other gateways run without
# access logs, so only log warnings and errors here too.
NODE_ENV=production LOG_LEVEL=warn npm start > ./gateway_log.txt 2>&1
