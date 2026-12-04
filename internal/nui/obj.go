package nui

import (
	"errors"
	"mime"
	"net/http"
	"path/filepath"
	"strconv"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/nats-io/nats.go"
	"github.com/nats-io/nats.go/jetstream"
)

const OBJ_STREAM_PREFIX = "OBJ_"

type ObjStoreState struct {
	Bucket       string                       `json:"bucket"`
	Description  string                       `json:"description"`
	TTL          time.Duration                `json:"ttl"`
	StorageType  jetstream.StorageType        `json:"storage_type"`
	Replicas     int                          `json:"replicas"`
	Sealed       bool                         `json:"sealed"`
	Size         uint64                       `json:"size"`
	BackingStore string                       `json:"backing_store"`
	Metadata     map[string]string            `json:"metadata"`
	Compressed   bool                         `json:"compressed"`
	Config       *jetstream.ObjectStoreConfig `json:"config"`
}

func (a *App) NewObjectStoreState(status jetstream.ObjectStoreStatus) ObjStoreState {
	objStore := ObjStoreState{
		Bucket:       status.Bucket(),
		Description:  status.Description(),
		TTL:          status.TTL(),
		StorageType:  status.Storage(),
		Replicas:     status.Replicas(),
		Sealed:       status.Sealed(),
		Size:         status.Size(),
		BackingStore: status.BackingStore(),
		Metadata:     status.Metadata(),
		Compressed:   status.IsCompressed(),
		Config:       nil,
	}
	return objStore
}

func (a *App) HandleIndexObjStores(c *fiber.Ctx) error {
	js, ok, err := a.jsOrFail(c)
	if !ok {
		return err
	}
	objLister := js.ObjectStores(c.Context())
	var statuses []ObjStoreState
	for status := range objLister.Status() {
		if objLister.Error() != nil {
			return a.logAndFiberError(c, err, 500)
		}
		statuses = append(statuses, a.NewObjectStoreState(status))
	}
	return c.JSON(statuses)
}

func (a *App) HandleShowObjStore(c *fiber.Ctx) error {
	os, ok, err := a.objStoreOrFail(c, c.Params("bucket"))
	if !ok {
		return err
	}
	status, err := os.Status(c.Context())
	if err != nil {
		return a.logAndFiberError(c, err, 500)
	}
	objStore := a.NewObjectStoreState(status)
	// retrieve config from the related stream cause no direct api available for get obj store config
	stream, ok, err := a.streamOrFail(c, OBJ_STREAM_PREFIX+c.Params("bucket"))
	if !ok {
		return err
	}
	streamInfo, err := stream.Info(c.Context())
	if err != nil {
		return a.logAndFiberError(c, err, 500)
	}
	bucketConfig := parseStreamConfigToObjStoreConfig(status, streamInfo.Config)
	objStore.Config = bucketConfig
	return c.JSON(objStore)
}

func (a *App) HandleCreateObjStore(c *fiber.Ctx) error {
	js, ok, err := a.jsOrFail(c)
	if !ok {
		return err
	}
	objStoreConfig := jetstream.ObjectStoreConfig{}
	err = c.BodyParser(&objStoreConfig)
	if err != nil {
		return a.logAndFiberError(c, err, 422)
	}
	os, err := js.CreateObjectStore(c.Context(), objStoreConfig)
	if err != nil {
		return a.logAndFiberError(c, err, 500)
	}
	status, err := os.Status(c.Context())
	if err != nil {
		return a.logAndFiberError(c, err, 500)
	}
	return c.JSON(a.NewObjectStoreState(status))
}

func (a *App) HandleUpdateObjStore(c *fiber.Ctx) error {
	js, ok, err := a.jsOrFail(c)
	if !ok {
		return err
	}
	objStoreConfig := jetstream.ObjectStoreConfig{}
	err = c.BodyParser(&objStoreConfig)
	if err != nil {
		return a.logAndFiberError(c, err, 422)
	}
	os, err := js.UpdateObjectStore(c.Context(), objStoreConfig)
	if err != nil {
		return a.logAndFiberError(c, err, 500)
	}
	status, err := os.Status(c.Context())
	if err != nil {
		return a.logAndFiberError(c, err, 500)
	}
	return c.JSON(a.NewObjectStoreState(status))
}

func (a *App) HandleDeleteObjStore(c *fiber.Ctx) error {
	js, ok, err := a.jsOrFail(c)
	if !ok {
		return err
	}
	bucket := c.Params("bucket")
	_, ok, err = a.objStoreOrFail(c, c.Params("bucket"))
	if !ok {
		return err
	}
	err = js.DeleteObjectStore(c.Context(), bucket)
	if err != nil {
		return a.logAndFiberError(c, err, 500)
	}
	return c.SendStatus(200)
}

func (a *App) HandleListObjInfos(c *fiber.Ctx) error {
	js, ok, err := a.jsOrFail(c)
	if !ok {
		return err
	}
	os, err := js.ObjectStore(c.Context(), c.Params("bucket"))
	if err != nil {
		if errors.Is(err, jetstream.ErrBucketNotFound) {
			return c.JSON([]*jetstream.ObjectInfo{})
		}
		return a.logAndFiberError(c, err, 500)
	}
	opts := []jetstream.ListObjectsOpt{}
	if c.Query("show_deleted") == "true" {
		opts = append(opts, jetstream.ListObjectsShowDeleted())
	}
	objInfos, err := os.List(c.Context(), opts...)
	if err != nil {
		if errors.Is(err, jetstream.ErrNoObjectsFound) {
			return c.JSON([]*jetstream.ObjectInfo{})
		}
		return a.logAndFiberError(c, err, 500)
	}
	return c.JSON(objInfos)
}

func (a *App) HandleGetObjInfo(c *fiber.Ctx) error {
	os, ok, err := a.objStoreOrFail(c, c.Params("bucket"))
	if !ok {
		return err
	}
	objInfo, ok, err := a.objInfoOrFail(c, os, c.Params("object"), c.Query("show_deleted") == "true")
	if !ok {
		return err
	}
	return c.JSON(objInfo)
}

func (a *App) HandleUpdateObjInfo(c *fiber.Ctx) error {
	os, ok, err := a.objStoreOrFail(c, c.Params("bucket"))
	if !ok {
		return err
	}
	objInfo, ok, err := a.objInfoOrFail(c, os, c.Params("object"), c.Query("show_deleted") == "true")
	if !ok {
		return err
	}
	objMeta := jetstream.ObjectMeta{}
	err = c.BodyParser(&objMeta)
	if err != nil {
		return a.logAndFiberError(c, err, 422)
	}
	err = os.UpdateMeta(c.Context(), c.Params("object"), objMeta)
	if err != nil {
		return a.logAndFiberError(c, err, 500)
	}
	name := objMeta.Name
	if name == "" {
		name = c.Params("object")
	}
	objInfo, ok, err = a.objInfoOrFail(c, os, name, c.Query("show_deleted") == "true")
	if !ok {
		return err
	}
	return c.JSON(objInfo)
}

func (a *App) HandleDownloadObj(c *fiber.Ctx) error {
	os, ok, err := a.objStoreOrFail(c, c.Params("bucket"))
	if !ok {
		return err
	}
	objResult, ok, err := a.objResultOrFail(c, os, c.Params("object"), c.Query("show_deleted") == "true")
	if !ok {
		return err
	}
	objInfo, ok, err := a.objInfoOrFail(c, os, c.Params("object"), c.Query("show_deleted") == "true")
	if !ok {
		_ = objResult.Close()
		return err
	}
	// fasthttp reads and closes the stream after the handler returns.
	contentType := objInfo.Headers.Get("Content-Type")
	if contentType == "" {
		contentType = mime.TypeByExtension(filepath.Ext(objInfo.Name))
	}
	if contentType == "" {
		contentType = "application/octet-stream"
	}
	c.Set("Content-Type", contentType)
	c.Set("Content-Length", strconv.FormatUint(objInfo.Size, 10))
	return c.SendStream(objResult, int(objInfo.Size))
}

func (a *App) HandleUploadObj(c *fiber.Ctx) error {
	js, ok, err := a.jsOrFail(c)
	if !ok {
		return err
	}
	fh, err := c.FormFile("payload")
	if err != nil {
		return a.logAndFiberError(c, err, 422)
	}
	f, err := fh.Open()
	if err != nil {
		return a.logAndFiberError(c, err, 500)
	}
	defer f.Close()
	os, err := js.ObjectStore(c.Context(), c.Params("bucket"))
	if err != nil {
		if !errors.Is(err, jetstream.ErrBucketNotFound) {
			return a.logAndFiberError(c, err, 500)
		}
		os, err = js.CreateObjectStore(c.Context(), jetstream.ObjectStoreConfig{
			Bucket: c.Params("bucket"),
		})
		if err != nil {
			return a.logAndFiberError(c, err, 500)
		}
	}
	objMeta := jetstream.ObjectMeta{
		Name: c.Params("object"),
	}
	if contentType := fh.Header.Get("Content-Type"); contentType != "" {
		objMeta.Headers = nats.Header{
			"Content-Type": []string{contentType},
		}
	}
	_, err = os.Put(c.Context(), objMeta, f)
	if err != nil {
		return a.logAndFiberError(c, err, 500)
	}
	return c.SendStatus(http.StatusOK)
}

func (a *App) DeleteObj(c *fiber.Ctx) error {
	os, ok, err := a.objStoreOrFail(c, c.Params("bucket"))
	if !ok {
		return err
	}
	_, ok, err = a.objInfoOrFail(c, os, c.Params("object"), c.Query("show_deleted") == "true")
	if !ok {
		return err
	}
	err = os.Delete(c.Context(), c.Params("object"))
	if err != nil {
		return a.logAndFiberError(c, err, 500)
	}
	return c.SendStatus(200)
}

func parseStreamConfigToObjStoreConfig(bs jetstream.ObjectStoreStatus, scfg jetstream.StreamConfig) *jetstream.ObjectStoreConfig {
	return &jetstream.ObjectStoreConfig{
		Bucket:      bs.Bucket(),
		Description: bs.Description(),
		TTL:         bs.TTL(),
		MaxBytes:    scfg.MaxBytes,
		Storage:     bs.Storage(),
		Replicas:    bs.Replicas(),
		Placement:   scfg.Placement,
		Compression: bs.IsCompressed(),
		Metadata:    bs.Metadata(),
	}
}
