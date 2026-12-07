#!/bin/bash
version="1.0.7"

mkdir -p build/
cd build
../configure
make
cd ..
docker build -t player .
docker tag  player localhost:32000/player:$version
docker push localhost:32000/player:$version
