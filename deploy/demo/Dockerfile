# Serves two looping clips as RTSP cameras.
FROM bluenviron/mediamtx:1.23.0-ffmpeg

# CC BY 4.0, https://github.com/intel-iot-devkit/sample-videos
ADD https://github.com/intel-iot-devkit/sample-videos/raw/master/person-bicycle-car-detection.mp4 /tmp/street.mp4
# MIT, https://github.com/ankandrew/fast-alpr
ADD https://github.com/ankandrew/fast-alpr/raw/master/assets/test_image.png /tmp/gate.png

# Frequent keyframes let a viewer join quickly. The gate clip fades to black
# so that each loop looks like a new car arriving.
RUN mkdir /clips \
    && ffmpeg -loglevel error -i /tmp/street.mp4 -an \
        -c:v libx264 -preset fast -g 25 -bf 0 -pix_fmt yuv420p \
        /clips/street.mp4 \
    && ffmpeg -loglevel error -loop 1 -framerate 15 -t 20 -i /tmp/gate.png -an \
        -vf "scale=1280:-2,fade=in:d=1,fade=out:st=14:d=1" \
        -c:v libx264 -preset fast -g 15 -bf 0 -pix_fmt yuv420p \
        /clips/gate.mp4 \
    && rm /tmp/street.mp4 /tmp/gate.png

COPY deploy/demo/mediamtx.yml /mediamtx.yml
