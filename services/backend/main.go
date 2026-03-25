package main

import (
	"crypto/sha1"
	"encoding/hex"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/gofiber/fiber/v2/middleware/cors"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

type Attachment struct {
	ID        uint      `json:"id" gorm:"primaryKey"`
	Name      string    `json:"name"`
	Kind      string    `json:"kind"`
	CreatedAt time.Time `json:"createdAt"`
}

type CreateAttachmentRequest struct {
	Name string `json:"name"`
	Kind string `json:"kind"`
}

type Report struct {
	TotalAttachments     int    `json:"totalAttachments"`
	LatestAttachmentID   uint   `json:"latestAttachmentId"`
	LatestAttachment     string `json:"latestAttachmentName"`
	LatestAttachmentKind string `json:"latestAttachmentKind"`
}

func main() {
	dbPath := filepath.Join("data", "cache-poc.db")
	if err := os.MkdirAll(filepath.Dir(dbPath), 0o755); err != nil {
		panic(err)
	}

	db, err := gorm.Open(sqlite.Open(dbPath), &gorm.Config{})
	if err != nil {
		panic(err)
	}

	if err := db.AutoMigrate(&Attachment{}); err != nil {
		panic(err)
	}

	if err := seedAttachments(db); err != nil {
		panic(err)
	}

	app := fiber.New()
	app.Use(cors.New(cors.Config{
		AllowOrigins: "http://localhost:5173",
		AllowHeaders: "Origin, Content-Type, Accept, If-None-Match",
	}))

	app.Get("/v1/attachments", func(c *fiber.Ctx) error {
		var attachments []Attachment
		if err := db.Order("id asc").Find(&attachments).Error; err != nil {
			return fiber.NewError(fiber.StatusInternalServerError, err.Error())
		}

		return respondWithCache(c, attachments)
	})

	app.Post("/v1/attachments", func(c *fiber.Ctx) error {
		var req CreateAttachmentRequest
		if err := c.BodyParser(&req); err != nil {
			return fiber.NewError(fiber.StatusBadRequest, "invalid JSON body")
		}

		req.Name = strings.TrimSpace(req.Name)
		req.Kind = strings.TrimSpace(req.Kind)
		if req.Name == "" {
			return fiber.NewError(fiber.StatusBadRequest, "name is required")
		}
		if req.Kind == "" {
			req.Kind = "document"
		}

		attachment := Attachment{Name: req.Name, Kind: req.Kind}
		if err := db.Create(&attachment).Error; err != nil {
			return fiber.NewError(fiber.StatusInternalServerError, err.Error())
		}

		return c.Status(fiber.StatusCreated).JSON(attachment)
	})

	app.Get("/v1/reports", func(c *fiber.Ctx) error {
		report, err := deriveReport(db)
		if err != nil {
			return fiber.NewError(fiber.StatusInternalServerError, err.Error())
		}

		return respondWithCache(c, report)
	})

	if err := app.Listen(":8080"); err != nil {
		panic(err)
	}
}

func seedAttachments(db *gorm.DB) error {
	var count int64
	if err := db.Model(&Attachment{}).Count(&count).Error; err != nil {
		return err
	}
	if count > 0 {
		return nil
	}

	seed := []Attachment{
		{Name: "budget-summary.pdf", Kind: "pdf"},
		{Name: "impact-photo.jpg", Kind: "image"},
		{Name: "application-notes.txt", Kind: "text"},
	}
	return db.Create(&seed).Error
}

func deriveReport(db *gorm.DB) (Report, error) {
	var total int64
	if err := db.Model(&Attachment{}).Count(&total).Error; err != nil {
		return Report{}, err
	}

	var latest Attachment
	err := db.Order("id desc").Limit(1).Find(&latest).Error
	if err != nil {
		return Report{}, err
	}

	report := Report{TotalAttachments: int(total)}
	if latest.ID != 0 {
		report.LatestAttachmentID = latest.ID
		report.LatestAttachment = latest.Name
		report.LatestAttachmentKind = latest.Kind
	}

	return report, nil
}

func respondWithCache(c *fiber.Ctx, payload any) error {
	body, err := json.Marshal(payload)
	if err != nil {
		return err
	}

	hash := sha1.Sum(body)
	etag := "\"" + hex.EncodeToString(hash[:]) + "\""

	c.Set(fiber.HeaderCacheControl, "public, max-age=10")
	c.Set(fiber.HeaderETag, etag)

	if tagMatches(c.Get(fiber.HeaderIfNoneMatch), etag) {
		return c.SendStatus(fiber.StatusNotModified)
	}

	c.Type("json")
	return c.Send(body)
}

func tagMatches(ifNoneMatch string, currentETag string) bool {
	trimmed := strings.TrimSpace(ifNoneMatch)
	if trimmed == "" {
		return false
	}
	if trimmed == "*" {
		return true
	}

	tags := strings.Split(trimmed, ",")
	for _, tag := range tags {
		candidate := strings.TrimSpace(tag)
		if candidate == currentETag || strings.TrimPrefix(candidate, "W/") == currentETag {
			return true
		}
	}

	return false
}
