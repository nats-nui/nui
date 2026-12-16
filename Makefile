.PHONY: dev dev-web build test docker docker-multiarch docker-run

WAILS = go run github.com/wailsapp/wails/v2/cmd/wails@v2.17.1

DOCKER_IMAGE ?= nui
DOCKER_TAG ?= local
VERSION ?= edge-$(shell git rev-parse --short HEAD)
DOCKER_PLATFORMS ?= linux/amd64,linux/arm64

dev:
	WAILS_DEV_ALLOWED_HOSTS="wails.localhost,$$WAILS_DEV_ALLOWED_HOSTS" $(WAILS) dev --appargs "--db-path=db --log-output=logs"

dev-web:
	npm --prefix frontend run build && go run cmd/server/main.go --db-path=db --cddl-schemas-path=./tests/cddlschemas/default

build:
	$(WAILS) build -tags webkit2_41

test:
	go test -v ./...

docker:
	docker buildx build --load \
		--build-arg VERSION=$(VERSION) \
		-t $(DOCKER_IMAGE):$(DOCKER_TAG) .

docker-multiarch:
	docker buildx build \
		--platform $(DOCKER_PLATFORMS) \
		--build-arg VERSION=$(VERSION) \
		-t $(DOCKER_IMAGE):$(DOCKER_TAG) .

docker-run:
	docker run --rm -p 31311:31311 $(DOCKER_IMAGE):$(DOCKER_TAG)
