# ---- build stage ----------------------------------------------------------
FROM mcr.microsoft.com/dotnet/sdk:8.0 AS build
WORKDIR /src

# Restore first (better layer caching) then publish.
COPY Pkce.Api.csproj ./
RUN dotnet restore Pkce.Api.csproj

COPY . ./
RUN dotnet publish Pkce.Api.csproj -c Release -o /app/publish /p:UseAppHost=false

# ---- runtime stage --------------------------------------------------------
FROM mcr.microsoft.com/dotnet/aspnet:8.0 AS final
WORKDIR /app
COPY --from=build /app/publish ./

ENV ASPNETCORE_URLS=http://+:8080
EXPOSE 8080

ENTRYPOINT ["dotnet", "Pkce.Api.dll"]
