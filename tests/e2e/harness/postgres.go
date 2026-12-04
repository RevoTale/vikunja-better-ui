package main

import (
	"context"
	"crypto/rand"
	"net"
	"os"
	"strings"
	"time"
)

const postgresImage = "postgres:19.0-trixie@sha256:4ea94de574c17f0372722806c949757050fbb1cd7648410fe45d6bba275cc00e"

func (h *harness) startPostgres(ctx context.Context) error {
	address, err := freeAddress(ctx)
	if err != nil {
		return err
	}
	_, port, err := net.SplitHostPort(address)
	if err != nil {
		return err
	}
	host, err := os.Hostname()
	if err != nil {
		return err
	}
	h.databaseContainer = "vbu-e2e-postgres-" + strings.ToLower(rand.Text())
	// Only this disposable loopback fixture uses trust authentication.
	if err = h.command(ctx, "docker", "run", "--detach", "--rm", "--name", h.databaseContainer,
		"--label", "io.l-you.project=vikunja-better-ui", "--label", "io.l-you.run-id="+h.databaseContainer,
		"--label", "io.l-you.purpose=playwright-postgres", "--label", "io.l-you.data=reproducible",
		"--network", "container:"+host, "--tmpfs", "/var/lib/postgresql:rw,size=512m",
		"--env", "POSTGRES_HOST_AUTH_METHOD=trust", "--env", "POSTGRES_USER=vikunja_test",
		"--env", "POSTGRES_DB=vikunja_test", postgresImage,
		"postgres", "-p", port, "-c", "listen_addresses=127.0.0.1").Run(); err != nil {
		return err
	}
	h.environment = append(h.environment, "VIKUNJA_DATABASE_TYPE=postgres", "VIKUNJA_DATABASE_HOST="+address,
		"VIKUNJA_DATABASE_USER=vikunja_test", "VIKUNJA_DATABASE_PASSWORD=", "VIKUNJA_DATABASE_DATABASE=vikunja_test",
		"VIKUNJA_DATABASE_SSLMODE=disable")
	return waitPostgres(ctx, address)
}

func waitPostgres(ctx context.Context, address string) error {
	ctx, cancel := context.WithTimeout(ctx, readinessTimeout)
	defer cancel()
	for {
		if postgresSessionReady(ctx, address) {
			return nil
		}
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(sampleInterval):
		}
	}
}

func (h *harness) cleanupPostgres(ctx context.Context, failed bool) {
	if h.databaseContainer == "" {
		return
	}
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), readinessTimeout)
	defer cancel()
	if failed {
		_ = h.command(ctx, "docker", "logs", "--tail", "80", h.databaseContainer).Run()
	}
	_ = h.command(ctx, "docker", "rm", "-f", h.databaseContainer).Run()
}
