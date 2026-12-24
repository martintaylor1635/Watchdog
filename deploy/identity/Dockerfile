# WSO2 Identity Server for local development, reachable under one name from
# browsers and containers alike. Its admin password is public: never expose it.
FROM wso2/wso2is:7.3.0

RUN cat >> wso2is-7.3.0/repository/conf/deployment.toml <<'EOF'

[keystore.tls]
file_name = "identity.p12"
type = "PKCS12"
password = "wso2carbon"
alias = "identity"
key_password = "wso2carbon"
EOF
RUN sed -i 's/^hostname = "localhost"$/hostname = "identity.localhost"/' \
        wso2is-7.3.0/repository/conf/deployment.toml \
    && mkdir tls \
    && ln -s /home/wso2carbon/tls/identity.p12 \
        wso2is-7.3.0/repository/resources/security/identity.p12

COPY deploy/identity/start.sh ./
ENTRYPOINT ["sh", "/home/wso2carbon/start.sh"]
