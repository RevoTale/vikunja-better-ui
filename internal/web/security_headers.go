package web

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"net/http"
)

type cspNonceContextKey struct{}

// SecurityHeaders installs a per-request CSP nonce and browser security policies.
func SecurityHeaders(hsts bool) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
			nonce, err := newCSPNonce()
			if err != nil {
				http.Error(writer, "security policy unavailable", http.StatusInternalServerError)
				return
			}
			writer.Header().Set("Content-Security-Policy",
				"default-src 'self'; connect-src 'self'; media-src 'self' blob:; img-src 'self' data:; "+
					"style-src 'self' 'unsafe-inline'; style-src-elem 'self' 'nonce-"+nonce+"'; "+
					"style-src-attr 'unsafe-inline'; script-src 'self'; base-uri 'none'; "+
					"form-action 'self'; frame-ancestors 'none'")
			writer.Header().Set("Referrer-Policy", "no-referrer")
			writer.Header().Set("X-Content-Type-Options", "nosniff")
			writer.Header().Set("X-Frame-Options", "DENY")
			if hsts {
				writer.Header().Set("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
			}
			next.ServeHTTP(writer, request.WithContext(context.WithValue(request.Context(), cspNonceContextKey{}, nonce)))
		})
	}
}

func newCSPNonce() (string, error) {
	const nonceBytes = 16
	value := make([]byte, nonceBytes)
	if _, err := rand.Read(value); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(value), nil
}

func cspNonce(ctx context.Context) string {
	nonce, _ := ctx.Value(cspNonceContextKey{}).(string)
	return nonce
}
