# This is a multi-stage build to reduce the size of the final image.

# The first stage is used to build the application. It installs all the dependencies and builds the app.
# This creates a temporary image of > 1 GB.

# The second stage is used to serve the app using nginx. It copies the build folder from the first stage
# and weighs only ~ 80 MB.

ARG NODE_VERSION=24

# Stage 1: Generate SSL certificate
FROM alpine AS cert-gen

RUN apk add --no-cache openssl

WORKDIR /certs

RUN openssl req -new -newkey rsa:2048 -days 365 -nodes -x509 \
    -subj "/C=US/ST=State/L=City/O=Organization/CN=localhost" \
    -keyout server.key -out server.crt

# Stage 2: Build the wheel package for the converter part of the UI.
FROM python:3.12 AS wheel-builder

COPY src/libs/converter/ .

# Install Poetry and build the wheel package.
RUN pip install --no-cache-dir "poetry ~= 2.1.3" \
    && poetry build --format wheel --no-ansi

# Stage 3: Build the application.
FROM node:${NODE_VERSION} AS build

# Directory where the app is installed and run.
WORKDIR /usr/src/app

# Copy SSL certificate from the cert-gen stage

# First, copy package.json and package-lock.json to install dependencies.
COPY package.json package-lock.json ./

# Install app dependencies using npm ci as it is preferred for automated builds.
RUN npm ci

# Bundle app source.
COPY . .

# Set HOME to /usr/src/app.
# This is needed to make sure that the git config is stored in the correct directory.
# Otherwise, the git config is stored in the root directory, which is not allowed.
# Also, pip installs some packages using the --user option, which requires HOME to be set.
ENV HOME=/usr/src/app
RUN git config --global --add safe.directory /usr/src/app

# Run the setup script to identify the git commit hash and write it to a file.
# This file is later used to display the commit hash in the UI.
RUN npm run identify

# Copy the wheel package for the converter library from the previous build stage.
# This library is used in the UI.
COPY --from=wheel-builder dist/*.whl public/libs/converter/dist/

# Default deployment type can be overwritten by docker build --build-arg DEPLOYMENT=dev ...
ARG DEPLOYMENT=prod

# Optional error and performance reporting to a Sentry-compatible server (GlitchTip or Sentry).
# Empty means the app reports nothing; see the Observability section of README.md.
ARG SENTRY_DSN=""
ARG TELEMETRY_ENVIRONMENT=""
ARG TELEMETRY_TRACES_SAMPLE_RATE=""
ARG TELEMETRY_TRACE_PROPAGATION_TARGETS=""

RUN echo "Deploying for ${DEPLOYMENT}"

# Build the app.
RUN npx cross-env "REACT_APP_DEPLOYMENT=${DEPLOYMENT}" \
    "REACT_APP_SENTRY_DSN=${SENTRY_DSN}" \
    "REACT_APP_TELEMETRY_ENVIRONMENT=${TELEMETRY_ENVIRONMENT}" \
    "REACT_APP_TELEMETRY_TRACES_SAMPLE_RATE=${TELEMETRY_TRACES_SAMPLE_RATE}" \
    "REACT_APP_TELEMETRY_TRACE_PROPAGATION_TARGETS=${TELEMETRY_TRACE_PROPAGATION_TARGETS}" \
    npm run build

# The step below is a JavaScript module that fixes a bug 
# related to the paths of static assets in a React application. 
# The bug is caused by a known issue in the create-react-app package, 
# which results in duplicate static/js entries in the paths of some chunk files.
RUN npm run fix-web-dev

# Stage 4: Serve the app using Nginx.
FROM nginx:alpine

# Remove the default Nginx configuration
RUN rm /etc/nginx/conf.d/default.conf

# Copy SSL certificate from the build stage
COPY --from=cert-gen /certs /etc/nginx/conf.d

# Copy the build folder from the build stage
COPY --from=build /usr/src/app/build /usr/share/nginx/html

# Copy the custom Nginx configuration
COPY nginx.conf /etc/nginx/conf.d/app.conf

EXPOSE 80
EXPOSE 443

CMD ["nginx", "-g", "daemon off;"]

