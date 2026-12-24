#!/bin/sh
# Creates the certificate on the first start, then starts the server.
# The tls folder is a volume, so the application can trust the certificate.
set -e

tls="$WORKING_DIRECTORY/tls"
truststore="$WSO2_SERVER_HOME/repository/resources/security/client-truststore.p12"
export_password="wso2carbon"

if [ ! -f "$tls/identity.p12" ]; then
    keytool -genkeypair -alias identity -dname "CN=identity.localhost" \
        -ext "SAN=dns:identity.localhost,dns:localhost" \
        -keyalg RSA -keysize 2048 -validity 825 \
        -storetype PKCS12 -keystore "$tls/identity.p12" \
        -storepass "$export_password"
fi
keytool -exportcert -rfc -alias identity -keystore "$tls/identity.p12" \
    -storepass "$export_password" -file "$tls/identity.pem"

# The server calls itself over HTTPS, so it has to trust itself too.
keytool -delete -alias identity -keystore "$truststore" \
    -storepass "$export_password" >/dev/null 2>&1 || true
keytool -importcert -noprompt -alias identity -file "$tls/identity.pem" \
    -keystore "$truststore" -storepass "$export_password"

exec "$WORKING_DIRECTORY/docker-entrypoint.sh"
