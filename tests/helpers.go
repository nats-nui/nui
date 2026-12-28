package tests

import (
	"fmt"
	"net/http"
	"path/filepath"
	"strconv"
	"time"

	"github.com/gavv/httpexpect/v2"
	"github.com/nats-io/nats.go"
	"github.com/nats-io/nats.go/jetstream"
)

// Static insecure certs used by TLS integration tests (see tests/nats_secured.conf).
var insecureTLSCerts = struct {
	caPath     string
	serverCert string
	serverKey  string
	clientCert string
	clientKey  string
}{
	caPath:     filepath.Join("certs_insecure", "tests-ca.pem"),
	serverCert: filepath.Join("certs_insecure", "tests-server-cert.pem"),
	serverKey:  filepath.Join("certs_insecure", "tests-server-key.pem"),
	clientCert: filepath.Join("certs_insecure", "tests-client-cert.pem"),
	clientKey:  filepath.Join("certs_insecure", "tests-client-key.pem"),
}

// newConnection creates a new connection with the given JSON payload.
// the string must contain a [%s] placeholder for the that will be replaced with nats test server url.
func (s *NuiTestSuite) newConnection(jsonPayload string) string {
	r := s.e.POST("/api/connection").
		WithBytes([]byte(fmt.Sprintf(jsonPayload, "localhost:"+strconv.Itoa(s.natsServerOpts.Port)))).
		Expect()

	r.Status(http.StatusOK)
	r.JSON().Object().Value("id").String().NotEmpty()
	return r.JSON().Object().Value("id").String().Raw()
}

func (s *NuiTestSuite) defaultConn() string {
	newConn := `{
		"name": "default",
		"hosts": ["%s"],
		"subscriptions": []
	}`
	return s.newConnection(newConn)
}

func (s *NuiTestSuite) filledStream(name string, subjects ...string) jetstream.Stream {
	if len(subjects) == 0 {
		subjects = append(subjects, "sub1")
	}
	stream, err := s.emptyStream(name, subjects...)
	for i := 1; i <= 15; i++ {
		_, err = s.js.Publish(s.ctx, subjects[0], []byte("msg"+strconv.Itoa(i)))
		s.NoError(err)
	}
	return stream
}

func (s *NuiTestSuite) filledStreamMultiSub(name, sub1, sub2 string) jetstream.Stream {
	stream, err := s.emptyStream(name, sub1, sub2)
	for i := 1; i <= 10; i++ {
		nMsg := nats.NewMsg(sub1)
		nMsg.Data = []byte("msg" + strconv.Itoa(i))
		nMsg.Header.Add("key1", "val1")
		nMsg.Header.Add("key1", "val2")
		nMsg.Header.Add("key2", "val3")
		_, err = s.js.PublishMsg(s.ctx, nMsg)
		s.NoError(err)
		if i%2 == 0 {
			nMsg.Subject = sub2
			_, err = s.js.PublishMsg(s.ctx, nMsg)
			s.NoError(err)
		}
	}
	return stream
}

func (s *NuiTestSuite) emptyStream(name string, subjects ...string) (jetstream.Stream, error) {

	stream, err := s.js.CreateStream(s.ctx, jetstream.StreamConfig{
		Name:     name,
		Subjects: subjects,
		Storage:  jetstream.MemoryStorage,
	})
	s.NoError(err)
	return stream, err
}

// directStream allows direct reads, which NUI uses to read messages in batches.
func (s *NuiTestSuite) directStream(name string, subjects ...string) {
	_, err := s.js.CreateStream(s.ctx, jetstream.StreamConfig{
		Name:        name,
		Subjects:    subjects,
		Storage:     jetstream.MemoryStorage,
		AllowDirect: true,
	})
	s.Require().NoError(err)
}

// countRequests counts the requests sent to a JetStream API subject.
func (s *NuiTestSuite) countRequests(subject string) (count func() int) {
	sub, err := s.nc.SubscribeSync(subject)
	s.Require().NoError(err)
	s.Require().NoError(s.nc.Flush())
	return func() int {
		s.Require().NoError(s.nc.Flush())
		pending, _, err := sub.Pending()
		s.Require().NoError(err)
		s.Require().NoError(sub.Unsubscribe())
		return pending
	}
}

func (s *NuiTestSuite) publishSubjects(subjects ...string) {
	for _, subject := range subjects {
		_, err := s.js.Publish(s.ctx, subject, []byte(subject))
		s.NoError(err)
	}
}

func (s *NuiTestSuite) publishN(subject string, n int) {
	for i := 0; i < n; i++ {
		_, err := s.js.Publish(s.ctx, subject, []byte(subject))
		s.NoError(err)
	}
}

func (s *NuiTestSuite) deleteSeqs(streamName string, seqs ...uint64) {
	stream, err := s.js.Stream(s.ctx, streamName)
	s.NoError(err)
	for _, seq := range seqs {
		s.NoError(stream.DeleteMsg(s.ctx, seq))
	}
}

func (s *NuiTestSuite) deleteSeqRange(streamName string, from, to uint64) {
	stream, err := s.js.Stream(s.ctx, streamName)
	s.Require().NoError(err)
	s.Require().NotNil(stream)
	for seq := from; seq <= to; seq++ {
		s.NoError(stream.DeleteMsg(s.ctx, seq))
	}
}

func messageSeqs(arr *httpexpect.Array) []uint64 {
	n := int(arr.Length().Raw())
	out := make([]uint64, n)
	for i := 0; i < n; i++ {
		out[i] = uint64(arr.Value(i).Object().Value("seq_num").Number().Raw())
	}
	return out
}

func (s *NuiTestSuite) streamMessages(connId, stream, query string) *httpexpect.Array {
	req := s.e.GET("/api/connection/" + connId + "/stream/" + stream + "/messages")
	if query != "" {
		req = req.WithQueryString(query)
	}
	return req.Expect().Status(http.StatusOK).JSON().Array()
}

func (s *NuiTestSuite) filledKvs(name string) jetstream.KeyValue {
	kv := s.emptyKvs(name)
	for i := 1; i <= 10; i++ {
		_, err := kv.Put(s.ctx, "key"+strconv.Itoa(i), []byte("value"+strconv.Itoa(i)))
		s.NoError(err)
	}
	return kv
}

func (s *NuiTestSuite) emptyKvs(name string) jetstream.KeyValue {
	config := jetstream.KeyValueConfig{
		Bucket:         name,
		Description:    "",
		History:        5,
		Storage:        jetstream.MemoryStorage,
		LimitMarkerTTL: 1 * time.Second,
	}

	kv, err := s.js.CreateKeyValue(s.ctx, config)
	s.NoError(err)
	return kv
}

func (s *NuiTestSuite) filledObjs(name string) jetstream.ObjectStore {
	os := s.emptyObjs(name)
	for i := 1; i <= 10; i++ {
		_, err := os.PutBytes(s.ctx, "obj"+strconv.Itoa(i), []byte("value"+strconv.Itoa(i)))
		s.NoError(err)
	}
	return os
}

func (s *NuiTestSuite) emptyObjs(name string) jetstream.ObjectStore {
	os, err := s.js.CreateObjectStore(s.ctx, jetstream.ObjectStoreConfig{
		Bucket:  name,
		Storage: jetstream.MemoryStorage,
	})
	s.NoError(err)
	return os
}

func (s *NuiTestSuite) ensureNoNuiConsumersPending(connId, stream string) {
	time.Sleep(200 * time.Millisecond)
	s.e.GET("/api/connection/" + connId + "/stream/" + stream + "/consumer").
		Expect().Status(http.StatusOK).JSON().Array().Length().IsEqual(0)
}
