package main

import (
	"context"
	"database/sql"
	"log"
	"net/http"
	"os"
	"time"

	_ "github.com/jackc/pgx/v5/stdlib"
)

func main() {
	addr := os.Getenv("API_ADDR")
	if addr == "" {
		addr = "127.0.0.1:8080"
	}

	databaseURL := os.Getenv("DATABASE_URL")
	if databaseURL == "" {
		log.Fatal("DATABASE_URL is required")
	}
	db, err := sql.Open("pgx", databaseURL)
	if err != nil {
		log.Fatal(err)
	}
	defer db.Close()

	if len(os.Args) > 1 {
		if len(os.Args) != 2 || os.Args[1] != "seed-admin" {
			log.Fatal("usage: osiris [seed-admin]")
		}
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		if err := seedAdmin(ctx, db, os.Getenv("OSIRIS_ADMIN_PASSWORD")); err != nil {
			log.Fatal(err)
		}
		return
	}

	server := &http.Server{
		Addr:              addr,
		Handler:           newHandler(db, os.Getenv("WEB_DIR"), os.Getenv("SESSION_SECURE") != "false"),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      15 * time.Second,
	}
	log.Printf("Osiris API listening on %s", addr)
	log.Fatal(server.ListenAndServe())
}
