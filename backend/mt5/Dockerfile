FROM ubuntu:24.04

ENV DEBIAN_FRONTEND=noninteractive \
    DISPLAY=:99 \
    WINEPREFIX=/home/mt5/.mt5

RUN dpkg --add-architecture i386 \
    && apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl gnupg wget \
    && install -d -m 0755 /etc/apt/keyrings \
    && wget -qO- https://dl.winehq.org/wine-builds/winehq.key | gpg --dearmor -o /etc/apt/keyrings/winehq-archive.key \
    && wget -q https://dl.winehq.org/wine-builds/ubuntu/dists/noble/winehq-noble.sources -O /etc/apt/sources.list.d/winehq-noble.sources \
    && apt-get update \
    && apt-get install -y --install-recommends winehq-staging \
    && apt-get install -y --no-install-recommends \
      fluxbox \
      fonts-wine \
      winbind \
      x11-utils \
      x11vnc \
      xterm \
      xvfb \
    && rm -rf /var/lib/apt/lists/*

RUN useradd --create-home --uid 10001 --shell /bin/bash mt5 \
    && mkdir -p /home/mt5/.mt5 \
    && chown -R mt5:mt5 /home/mt5

COPY container-entrypoint.sh /usr/local/bin/container-entrypoint
RUN chmod 0755 /usr/local/bin/container-entrypoint

USER mt5
WORKDIR /home/mt5

EXPOSE 5900
ENTRYPOINT ["/usr/local/bin/container-entrypoint"]
