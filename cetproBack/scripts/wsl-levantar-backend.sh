#!/usr/bin/env bash
# Levanta el backend dentro de WSL (Ubuntu) cuando Windows bloquea las DLL (Smart App Control).
# Requisitos (una sola vez): .NET 8 instalado en ~/.dotnet de Ubuntu (dotnet-install.sh --channel 8.0).
# Uso desde Windows:
#   wsl -d Ubuntu -- bash "/mnt/d/Universidad/Semestre8/Tecnologías/BackendCetproNicol/CetproNicolTecnologia/cetproBack/scripts/wsl-levantar-backend.sh"
# Queda en https://localhost:7260 (Swagger en /swagger). Se detiene con Ctrl+C o `pkill -x dotnet`.
set -e

export DOTNET_ROOT="$HOME/.dotnet"
export PATH="$HOME/.dotnet:$HOME/.dotnet/tools:$PATH"
export DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_NOLOGO=1
export ASPNETCORE_ENVIRONMENT=Development

REPO="${CETPRO_REPO:-/mnt/d/Universidad/Semestre8/Tecnologías/BackendCetproNicol/CetproNicolTecnologia}"
# Certificado de desarrollo de Windows exportado (ver README). Con él, el navegador confía en el HTTPS.
CERT="${CETPRO_CERT:-/mnt/c/Users/ACER/.cetpro/devcert.pfx}"
CERT_CLAVE="${CETPRO_CERT_CLAVE:-cetpro-dev}"
DESTINO="$HOME/cetpro"

# Se compila una copia dentro de Ubuntu (sin bin/obj) para no mezclar binarios de Windows y Linux.
mkdir -p "$DESTINO"
rm -rf "$DESTINO/cetproBack"
(cd "$REPO" && tar --exclude=bin --exclude=obj -cf - cetproBack) | tar -xf - -C "$DESTINO"
echo "Código copiado a $DESTINO/cetproBack"

if [ -f "$CERT" ]; then
  export ASPNETCORE_Kestrel__Certificates__Default__Path="$CERT"
  export ASPNETCORE_Kestrel__Certificates__Default__Password="$CERT_CLAVE"
else
  echo "AVISO: no se encontró $CERT; el navegador no confiará en el HTTPS (ver README)."
fi

cd "$DESTINO/cetproBack/src/CetproNicol.API"
exec dotnet run --launch-profile https
