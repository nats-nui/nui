package tests

import (
	"context"
	"encoding/json"
	"fmt"
	"math/rand/v2"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/gavv/httpexpect/v2"
	"github.com/nats-io/nats.go"
	"github.com/nats-io/nats.go/jetstream"
	"github.com/nats-nui/nui/pkg/testserver"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/suite"
)

func (s *NuiTestSuite) TestConnectionsRest() {
	e := s.e

	e.GET("/api/connection").
		Expect().
		Status(http.StatusOK).JSON().Array().IsEmpty()

	newConn := `{
		"name": "c1",
		"hosts": ["host1", "host2"]
	}`

	e.POST("/api/connection").
		WithBytes([]byte(newConn)).
		Expect().
		Status(http.StatusOK).
		JSON().Object().ContainsKey("id")

	a := e.GET("/api/connection").
		Expect().
		Status(http.StatusOK).JSON().Array()
	a.Length().IsEqual(1)
	a.Value(0).Object().Value("name").IsEqual("c1")
	a.Value(0).Object().Value("hosts").Array().Value(0).String().IsEqual("host1")
	a.Value(0).Object().Value("hosts").Array().Value(1).String().IsEqual("host2")

	id := a.Value(0).Object().Value("id").String().Raw()

	updatedConn := `{
		"name": "c1_updated",
		"hosts": ["host2", "host3"]
	}`

	e.POST("/api/connection/" + id).
		WithBytes([]byte(updatedConn)).
		Expect().
		Status(http.StatusOK)

	a = e.GET("/api/connection").
		Expect().
		Status(http.StatusOK).JSON().Array()
	a.Length().IsEqual(1)
	a.Value(0).Object().Value("name").IsEqual("c1_updated")
	a.Value(0).Object().Value("hosts").Array().Value(0).String().IsEqual("host2")

	newConnTls := `{
		"name": "c_tls",
		"hosts": ["host1", "host2"],
		"tls_auth": { "enabled": true, "cert_path": "cert_path", "key_path": "key_path", "ca_path": "ca_path", "handshake_first": true }
	}`

	// mocked nats server not support tls so connection data is saved but
	// connection test return a 500 error
	e.POST("/api/connection").
		WithBytes([]byte(newConnTls)).
		Expect().
		Status(http.StatusInternalServerError)

	// check tls paths are saved in connection entity
	a = e.GET("/api/connection").
		Expect().
		Status(http.StatusOK).JSON().Array()
	a.Length().IsEqual(2)

	// find the tls enabled connection and assert tls_auth fields exists
	tlsRes := a.Find(func(i int, v *httpexpect.Value) bool { return v.Object().Value("name").String().Raw() == "c_tls" })
	tlsRes.Object().Value("tls_auth").Object().Value("enabled").Boolean().IsTrue()
	tlsRes.Object().Value("tls_auth").Object().Value("cert_path").String().IsEqual("cert_path")
	tlsRes.Object().Value("tls_auth").Object().Value("key_path").String().IsEqual("key_path")
	tlsRes.Object().Value("tls_auth").Object().Value("ca_path").String().IsEqual("ca_path")
	tlsRes.Object().Value("tls_auth").Object().Value("handshake_first").Boolean().IsTrue()
}

func (s *NuiTestSuite) TestConnectionImport() {
	e := s.e
	r := e.POST("/api/connection/import/nats-cli").
		WithBytes([]byte(fmt.Sprintf(`{ "path": "%s" }`, "./clicontext"))).
		Expect().Status(http.StatusOK)
	r.JSON().Object().Value("connections").Array().Length().IsEqual(2)
	r.JSON().Object().Value("imports").Array().Length().IsEqual(3)
}

func (s *NuiTestSuite) TestMessagesSubscriptionRest() {
	e := s.e
	connId := s.defaultConn()
	a := e.GET("/api/connection/" + connId + "/messages/subscription").
		Expect().
		Status(http.StatusOK).
		JSON().Array()
	a.Length().IsEqual(0)

	// create a subscription list
	e.POST("/api/connection/" + connId + "/messages/subscription").
		WithBytes([]byte(`[{"subject": "sub1"}, {"subject": "sub2"}]`)).
		Expect().
		Status(http.StatusOK)

	// get the subscription list with new ones
	a = e.GET("/api/connection/" + connId + "/messages/subscription").
		Expect().
		Status(http.StatusOK).
		JSON().Array()
	a.Length().IsEqual(2)
	a.Value(0).Object().Value("subject").String().IsEqual("sub1")
}

func (s *NuiTestSuite) TestStreamRest() {
	e := s.e
	connId := s.defaultConn()

	// get void list of streams
	e.GET("/api/connection/" + connId + "/stream").
		Expect().Status(http.StatusOK).JSON().Array().Length().IsEqual(0)

	// create new one
	e.POST("/api/connection/" + connId + "/stream").
		WithBytes([]byte(`{"name": "stream1", "storage": "memory", "subjects": ["sub1", "sub2"]}`)).
		Expect().
		Status(http.StatusOK).
		JSON().Object().Value("config").Object().Value("name").String().IsEqual("stream1")

	// get list of streams with created one
	r1 := e.GET("/api/connection/" + connId + "/stream").
		Expect().
		Status(http.StatusOK).JSON().Array()
	r1.Length().IsEqual(1)
	r1.Value(0).Object().Value("config").Object().Value("name").IsEqual("stream1")

	// update stream
	e.POST("/api/connection/"+connId+"/stream/stream1").
		WithBytes([]byte(
			`{
                "name": "stream1", 
                "storage": "memory", 
                "subjects": ["sub1", "sub2", "sub3"],
                "metadata": {"meta_key": "meta_val"}
            }`,
		)).
		Expect().
		Status(http.StatusOK).
		JSON().Object().Value("config").Object().Value("subjects").
		Array().ContainsAll("sub1", "sub2", "sub3")

	// get stream by name
	r2 := e.GET("/api/connection/" + connId + "/stream/stream1").
		Expect().
		Status(http.StatusOK).JSON().Object()
	r2.Value("config").Object().Value("name").String().IsEqual("stream1")
	r2.Value("config").Object().Value("subjects").Array().ContainsAll("sub1", "sub2", "sub3")
	r2.Value("config").Object().Value("metadata").Object().Value("meta_key").String().IsEqual("meta_val")

	// delete stream
	e.DELETE("/api/connection/" + connId + "/stream/stream1").
		Expect().
		Status(http.StatusOK)

	// check list is void
	e.GET("/api/connection/" + connId + "/stream").
		Expect().Status(http.StatusOK).JSON().Array().Length().IsEqual(0)

	s.filledStreamMultiSub("filled_stream", "sub1", "sub2")
	time.Sleep(50 * time.Millisecond)

	// check that subject messages are added in state of the stream
	e.GET("/api/connection/" + connId + "/stream/filled_stream").
		Expect().
		Status(http.StatusOK).JSON().Object().Value("state").
		Object().Value("subjects").Object().Keys().Length().IsEqual(2)

}

func (s *NuiTestSuite) TestStreamPurge() {
	e := s.e
	connId := s.defaultConn()
	s.filledStreamMultiSub("stream1", "sub1", "sub2")

	// purge by subject
	e.POST("/api/connection/" + connId + "/stream/stream1/purge").
		WithBytes([]byte(`{"seq": null, "keep": null, "subject": "sub2"}`)).
		Expect().Status(204)

	e.GET("/api/connection/" + connId + "/stream/stream1/messages").
		Expect().Status(http.StatusOK).JSON().Array().Length().IsEqual(10)

	s.filledStreamMultiSub("stream2", "s2_sub1", "s2_sub2")

	// purge by seq number
	e.POST("/api/connection/" + connId + "/stream/stream2/purge").
		WithBytes([]byte(`{"seq": 5, "keep": null, "subject": null}`)).
		Expect().Status(204)

	r := e.GET("/api/connection/" + connId + "/stream/stream2/messages").
		Expect().Status(http.StatusOK)
	r.JSON().Array().Length().IsEqual(11)
	r.JSON().Array().Value(0).Object().Value("seq_num").IsEqual(5)

	s.filledStreamMultiSub("stream3", "s3_sub1", "s3_sub2")

	// purge keeping last 5 messages
	e.POST("/api/connection/" + connId + "/stream/stream3/purge").
		WithBytes([]byte(`{"seq": null, "keep": 5, "subject": null}`)).
		Expect().Status(204)

	e.GET("/api/connection/" + connId + "/stream/stream3/messages").
		Expect().Status(http.StatusOK).JSON().Array().Length().IsEqual(5)

}

func (s *NuiTestSuite) TestStreamConsumerRest() {
	e := s.e
	connId := s.defaultConn()
	stream := s.filledStreamMultiSub("stream1", "sub1", "sub2")
	e.GET("/api/connection/" + connId + "/stream/stream1/consumer").
		Expect().Status(http.StatusOK).JSON().Array().Length().IsEqual(0)

	// create new consumer
	_, err := stream.CreateOrUpdateConsumer(s.ctx, jetstream.ConsumerConfig{
		Name:          "consumer1",
		Durable:       "consumer1",
		DeliverPolicy: jetstream.DeliverAllPolicy,
	})
	s.NoError(err)

	// check list of consumers
	r := e.GET("/api/connection/" + connId + "/stream/stream1/consumer").
		Expect().Status(http.StatusOK).JSON().Array()
	r.Length().IsEqual(1)
	r.Value(0).Object().Value("name").String().IsEqual("consumer1")

	//check consumer by name
	e.GET("/api/connection/" + connId + "/stream/stream1/consumer/consumer1").
		Expect().Status(http.StatusOK).JSON().Object().Value("name").IsEqual("consumer1")

	// create a new consumer
	consumerConfig, _ := json.Marshal(jetstream.ConsumerConfig{
		Name:          "new_consumer",
		Durable:       "new_consumer",
		Description:   "",
		DeliverPolicy: 0,
		OptStartSeq:   0,
		Metadata:      map[string]string{"meta_key": "meta_val"},
	})
	e.POST("/api/connection/" + connId + "/stream/stream1/consumer").
		WithBytes(consumerConfig).Expect().Status(200)
	time.Sleep(2000 * time.Millisecond)
	// get the new consumer
	ro := e.GET("/api/connection/" + connId + "/stream/stream1/consumer/new_consumer").
		Expect().Status(200).JSON().Object()
	ro.Value("name").IsEqual("new_consumer")
	ro.Value("config").Object().Value("metadata").Object().Value("meta_key").String().IsEqual("meta_val")

	// update the new consumer
	consumerConfig, _ = json.Marshal(jetstream.ConsumerConfig{
		Name:          "new_consumer",
		Durable:       "",
		Description:   "description",
		DeliverPolicy: 0,
		OptStartSeq:   0,
	})
	e.POST("/api/connection/" + connId + "/stream/stream1/consumer/new_consumer").
		WithBytes(consumerConfig).Expect().Status(200)

	// get the updated consumer
	e.GET("/api/connection/" + connId + "/stream/stream1/consumer/new_consumer").
		Expect().Status(200).JSON().Object().Value("config").Object().Value("description").IsEqual("description")

	// delete the new consumer
	e.DELETE("/api/connection/" + connId + "/stream/stream1/consumer/new_consumer").
		Expect().Status(204)

	// check list of consumers
	e.GET("/api/connection/" + connId + "/stream/stream1/consumer").
		Expect().Status(http.StatusOK).JSON().Array().Length().IsEqual(1)

	// pause the consumer
	ro = e.POST("/api/connection/" + connId + "/stream/stream1/consumer/consumer1/pause_resume").
		WithBytes([]byte(`{"action": "pause", "pause_until": "2123-10-01T00:00:00Z"}`)).Expect().Status(200).JSON().Object()
	ro.Value("paused").Boolean().IsEqual(true)

	// resume the consumer
	ro = e.POST("/api/connection/" + connId + "/stream/stream1/consumer/consumer1/pause_resume").
		WithBytes([]byte(`{"action": "resume"}`)).Expect().Status(200).JSON().Object()
	ro.NotContainsKey("paused")

}

func (s *NuiTestSuite) TestStreamMessagesOnEmptyStream() {
	e := s.e
	connId := s.defaultConn()
	s.emptyStream("empty_stream")

	//get stream messages
	r := e.GET("/api/connection/" + connId + "/stream/empty_stream/messages").
		Expect().Status(http.StatusOK).JSON().Array()
	r.Length().IsEqual(0)

	//get messages with seq and interval query
	r = e.GET("/api/connection/" + connId + "/stream/empty_stream/messages").
		WithQueryString("seq_start=0&interval=1").
		Expect().Status(http.StatusOK).JSON().Array()
	r.Length().IsEqual(0)
}

func (s *NuiTestSuite) TestStreamMessagesIndex() {
	e := s.e
	connId := s.defaultConn()
	s.filledStreamMultiSub("stream1", "sub1", "sub2")

	//get stream messages
	r := e.GET("/api/connection/" + connId + "/stream/stream1/messages").
		Expect().Status(http.StatusOK).JSON().Array()
	r.Length().IsEqual(15)

	// check that messages are ordered by sequence number and filled with payload and headers
	r.Value(0).Object().Value("payload").NotEqual("")
	r.Value(0).Object().Value("seq_num").IsEqual(1)
	r.Value(1).Object().Value("received_at").NotEqual("0001-01-01T00:00:00Z")
	r.Value(1).Object().Value("headers").Object().Value("key1").Array().IsEqual([]string{"val1", "val2"})

	// filter by interval
	e.GET("/api/connection/" + connId + "/stream/stream1/messages").
		WithQueryString("interval=-5").
		Expect().Status(http.StatusOK).JSON().Array().Length().IsEqual(5)

	// filter by sequence number
	e.GET("/api/connection/" + connId + "/stream/stream1/messages").
		WithQueryString("seq_start=6").
		Expect().Status(http.StatusOK).JSON().Array().Length().IsEqual(10)

	// filter by subject
	e.GET("/api/connection/" + connId + "/stream/stream1/messages").
		WithQueryString("subjects=sub1").
		Expect().Status(http.StatusOK).JSON().Array().Length().IsEqual(10)

	s.ensureNoNuiConsumersPending(connId, "stream1")

}

func (s *NuiTestSuite) TestStreamMessagesIndexWithNegativeInterval() {
	// test negative interval to get latests messages
	connId := s.defaultConn()
	e := s.e
	// add a new stream to test
	s.filledStream("neg_stream", "neg_sub")
	stream, _ := s.js.Stream(s.ctx, "neg_stream")

	//delete some messages to test negative interval with "holes"
	_ = stream.DeleteMsg(s.ctx, 1)
	_ = stream.DeleteMsg(s.ctx, 2)
	_ = stream.DeleteMsg(s.ctx, 5)
	_ = stream.DeleteMsg(s.ctx, 7)
	_ = stream.DeleteMsg(s.ctx, 8)
	_ = stream.DeleteMsg(s.ctx, 9)
	_ = stream.DeleteMsg(s.ctx, 11)
	_ = stream.DeleteMsg(s.ctx, 12)

	// get from last seq last 2 messages
	r := e.GET("/api/connection/" + connId + "/stream/neg_stream/messages").
		WithQueryString("interval=-2").
		Expect().Status(http.StatusOK).JSON().Array()
	r.Length().IsEqual(2)
	r.Value(0).Object().Value("seq_num").IsEqual(14)
	r.Value(1).Object().Value("seq_num").IsEqual(15)

	// get from seq 13 last 2 messages (10 and 13
	r = e.GET("/api/connection/" + connId + "/stream/neg_stream/messages").
		WithQueryString("seq_start=13&interval=-2").
		Expect().Status(http.StatusOK).JSON().Array()
	r.Length().IsEqual(2)
	r.Value(0).Object().Value("seq_num").IsEqual(10)
	r.Value(1).Object().Value("seq_num").IsEqual(13)

	// get from seq 12 last 2 messages (7 and 10)
	r = e.GET("/api/connection/" + connId + "/stream/neg_stream/messages").
		WithQueryString("seq_start=12&interval=-2").
		Expect().Status(http.StatusOK).JSON().Array()
	r.Length().IsEqual(2)
	r.Value(0).Object().Value("seq_num").IsEqual(6)
	r.Value(1).Object().Value("seq_num").IsEqual(10)

	// get from seq 9 last 2 messages (3 and 6)
	r = e.GET("/api/connection/" + connId + "/stream/neg_stream/messages").
		WithQueryString("seq_start=9&interval=-2").
		Expect().Status(http.StatusOK).JSON().Array()
	r.Length().IsEqual(2)
	r.Value(0).Object().Value("seq_num").IsEqual(4)
	r.Value(1).Object().Value("seq_num").IsEqual(6)

	// get from seq 3 last 2 messages (only 3 because 1 and 2 are deleted)
	r = e.GET("/api/connection/" + connId + "/stream/neg_stream/messages").
		WithQueryString("seq_start=3&interval=-2").
		Expect().Status(http.StatusOK).JSON().Array()
	r.Length().IsEqual(1)
	r.Value(0).Object().Value("seq_num").IsEqual(3)

	// get from seq 2 last 2 messages (empty list)
	r = e.GET("/api/connection/" + connId + "/stream/neg_stream/messages").
		WithQueryString("seq_start=2&interval=-2").
		Expect().Status(http.StatusOK).JSON().Array()
	r.Length().IsEqual(0)

	// get with an interval bigger than the number of messages
	r = e.GET("/api/connection/" + connId + "/stream/neg_stream/messages").
		WithQueryString("interval=-20").
		Expect().Status(http.StatusOK).JSON().Array()
	r.Value(0).Object().Value("seq_num").IsEqual(3)

}

func (s *NuiTestSuite) TestStreamMessagesIndexOnWorkQueueStream() {
	e := s.e
	connId := s.defaultConn()

	// A WorkQueue stream only allows a single, non-overlapping consumer per
	// subject. NUI must therefore read messages directly from the stream
	// instead of creating a consumer, otherwise listing fails with
	// "multiple non-filtered consumers not allowed on workqueue stream".
	stream, err := s.js.CreateStream(s.ctx, jetstream.StreamConfig{
		Name:      "wq_stream",
		Subjects:  []string{"wq.>"},
		Storage:   jetstream.MemoryStorage,
		Retention: jetstream.WorkQueuePolicy,
	})
	s.NoError(err)
	for i := 1; i <= 10; i++ {
		_, err = s.js.Publish(s.ctx, "wq.high", []byte(fmt.Sprintf("msg%d", i)))
		s.NoError(err)
	}

	// Simulate a worker already bound to the subject: this is exactly what made
	// the previous consumer-based listing fail.
	_, err = stream.CreateOrUpdateConsumer(s.ctx, jetstream.ConsumerConfig{
		Durable:       "worker",
		FilterSubject: "wq.high",
		AckPolicy:     jetstream.AckExplicitPolicy,
	})
	s.NoError(err)

	// Listing all messages works without disturbing the worker.
	r := e.GET("/api/connection/" + connId + "/stream/wq_stream/messages").
		Expect().Status(http.StatusOK).JSON().Array()
	r.Length().IsEqual(10)
	r.Value(0).Object().Value("seq_num").IsEqual(1)
	r.Value(0).Object().Value("payload").NotEqual("")

	// Filtering by the very subject the worker consumes also works.
	e.GET("/api/connection/" + connId + "/stream/wq_stream/messages").
		WithQueryString("subjects=wq.high").
		Expect().Status(http.StatusOK).JSON().Array().Length().IsEqual(10)

	// Negative interval (used to load older messages) works too.
	rNeg := e.GET("/api/connection/" + connId + "/stream/wq_stream/messages").
		WithQueryString("interval=-3").
		Expect().Status(http.StatusOK).JSON().Array()
	rNeg.Length().IsEqual(3)
	rNeg.Value(0).Object().Value("seq_num").IsEqual(8)

	// The worker consumer is still present and untouched.
	e.GET("/api/connection/" + connId + "/stream/wq_stream/consumer").
		Expect().Status(http.StatusOK).JSON().Array().Length().IsEqual(1)
}

func (s *NuiTestSuite) TestStreamMessagesWithStartTime() {
	e := s.e
	connId := s.defaultConn()
	s.filledStream("stream", "sub1")
	time.Sleep(2 * time.Second)
	now := time.Now().UTC()
	s.js.Publish(context.Background(), "sub1", []byte("msg1"))
	s.js.Publish(context.Background(), "sub1", []byte("msg2"))

	// get messages from now
	r := e.GET("/api/connection/" + connId + "/stream/stream/messages").
		WithQueryString("start_time=" + now.Format(time.RFC3339)).
		Expect().Status(http.StatusOK).JSON().Array()
	r.Length().IsEqual(2)
	r.Value(0).Object().Value("payload").String().IsEqual("bXNnMQ==")
	r.Value(1).Object().Value("payload").String().IsEqual("bXNnMg==")
}

func (s *NuiTestSuite) TestStreamMessagesIndexAdvanced() {
	connId := s.defaultConn()

	// Merge: interleaved subjects, filter merge.a + merge.c.
	// seq 1 merge.a, 2 merge.b, 3 merge.c, 4 merge.a, 5 merge.b, 6 merge.c
	s.emptyStream("merge_stream", "merge.a", "merge.b", "merge.c")
	s.publishSubjects("merge.a", "merge.b", "merge.c", "merge.a", "merge.b", "merge.c")
	s.Equal([]uint64{1, 3, 4, 6}, messageSeqs(s.streamMessages(connId, "merge_stream", "subjects=merge.a,merge.c")))
	s.ensureNoNuiConsumersPending(connId, "merge_stream")

	// Holes: seq_start on a deleted sequence jumps to the next existing message.
	// seq 1-10, delete 4, 5, 6 → remaining 1, 2, 3, 7, 8, 9, 10
	s.emptyStream("hole_stream", "hole.events")
	s.publishN("hole.events", 10)
	s.deleteSeqs("hole_stream", 4, 5, 6)
	s.Equal([]uint64{7, 8, 9}, messageSeqs(s.streamMessages(connId, "hole_stream", "seq_start=4&interval=3")))
	s.ensureNoNuiConsumersPending(connId, "hole_stream")

	// Sparse backward: keep only at the ends, noise in between.
	// seq 1 sparse.keep, 2-21 sparse.noise, 22 sparse.keep
	// interval=-2 must grow the window past 20 noise messages to return both keeps.
	s.emptyStream("sparse_stream", "sparse.keep", "sparse.noise")
	s.publishSubjects("sparse.keep")
	s.publishN("sparse.noise", 20)
	s.publishSubjects("sparse.keep")
	s.Equal([]uint64{1, 22}, messageSeqs(s.streamMessages(connId, "sparse_stream", "subjects=sparse.keep&interval=-2")))
	s.ensureNoNuiConsumersPending(connId, "sparse_stream")

	// Pagination: 9 messages, pages of 3 (UI fetchNext / fetchPrev).
	s.emptyStream("page_stream", "page.events")
	s.publishN("page.events", 9)
	s.Equal([]uint64{1, 2, 3}, messageSeqs(s.streamMessages(connId, "page_stream", "seq_start=1&interval=3")))
	s.Equal([]uint64{4, 5, 6}, messageSeqs(s.streamMessages(connId, "page_stream", "seq_start=4&interval=3")))
	s.Equal([]uint64{1, 2, 3}, messageSeqs(s.streamMessages(connId, "page_stream", "seq_start=3&interval=-3")))
	s.Equal([]uint64{7, 8, 9}, messageSeqs(s.streamMessages(connId, "page_stream", "interval=-3")))
	s.ensureNoNuiConsumersPending(connId, "page_stream")

	// start_time edges on a 3-message stream (no sleep needed: times are ±1h).
	s.emptyStream("time_stream", "time.events")
	s.publishN("time.events", 3)
	before := time.Now().UTC().Add(-time.Hour).Format(time.RFC3339)
	after := time.Now().UTC().Add(time.Hour).Format(time.RFC3339)
	s.Equal([]uint64{1, 2, 3}, messageSeqs(s.streamMessages(connId, "time_stream", "start_time="+before+"&interval=3")))
	s.streamMessages(connId, "time_stream", "start_time="+after).Length().IsEqual(0)
	s.e.GET("/api/connection/"+connId+"/stream/time_stream/messages").
		WithQuery("start_time", "not-a-time").
		Expect().Status(http.StatusUnprocessableEntity)
	s.streamMessages(connId, "time_stream", "interval=0").Length().IsEqual(0)
	s.streamMessages(connId, "time_stream", "seq_start=100&interval=5").Length().IsEqual(0)
	s.ensureNoNuiConsumersPending(connId, "time_stream")

	// Binary search by start_time on a large stream with a hole around the midpoint.
	// 200 messages; delete 80-120 so GetMsg at mid (seq 100) lands in the hole.
	// Time boundary is after seq 100: first remaining message at/after that time is 121.
	s.emptyStream("seek_stream", "seek.events")
	s.publishN("seek.events", 100)
	time.Sleep(1100 * time.Millisecond)
	gap := time.Now().UTC().Format(time.RFC3339)
	s.publishN("seek.events", 100)
	s.deleteSeqRange("seek_stream", 80, 120)
	s.Equal([]uint64{121, 122, 123}, messageSeqs(s.streamMessages(connId, "seek_stream", "start_time="+gap+"&interval=3")))
	s.ensureNoNuiConsumersPending(connId, "seek_stream")
}

func (s *NuiTestSuite) TestStreamMessagesBackwardFarFromTail() {
	connId := s.defaultConn()
	const subject = "orders.source-a.2024-01-15"

	// A dense run of matches, all of them well before the end of the stream.
	// seq 1-3000 match, 3001-6300 are noise.
	s.emptyStream("tail_stream", subject, "noise")
	s.publishN(subject, 3000)
	s.publishN("noise", 3300)

	requests := s.countRequests("$JS.API.STREAM.MSG.GET.tail_stream")
	seqs := messageSeqs(s.streamMessages(connId, "tail_stream", "subjects="+subject+"&seq_start=6300&interval=-50"))
	s.Require().Len(seqs, 50)
	for i, seq := range seqs {
		s.Equal(uint64(2951+i), seq)
	}

	// Each message read is a round trip, so the cost must follow the page size
	// and not the number of matches in the stream.
	count := requests()
	s.Greater(count, 0)
	s.Less(count, 100)
	s.ensureNoNuiConsumersPending(connId, "tail_stream")
}

func (s *NuiTestSuite) TestStreamMessagesBackwardMixedDensity() {
	connId := s.defaultConn()

	// Two subjects with different densities, separated by noise:
	// seq 1-300 mix.a, 301-700 noise, 701 mix.b, 702-1200 noise, 1201-1202 mix.a, 1203-1300 noise
	s.emptyStream("mix_stream", "mix.a", "mix.b", "noise")
	_, err := s.js.CreateStream(s.ctx, jetstream.StreamConfig{
		Name:        "mix_direct",
		Storage:     jetstream.MemoryStorage,
		AllowDirect: true,
		Sources:     []*jetstream.StreamSource{{Name: "mix_stream"}},
	})
	s.Require().NoError(err)
	s.publishN("mix.a", 300)
	s.publishN("noise", 400)
	s.publishSubjects("mix.b")
	s.publishN("noise", 499)
	s.publishN("mix.a", 2)
	s.publishN("noise", 98)

	s.Require().Eventually(func() bool {
		direct, err := s.js.Stream(s.ctx, "mix_direct")
		return err == nil && direct.CachedInfo().State.Msgs == 1300
	}, 5*time.Second, 20*time.Millisecond)

	for _, name := range []string{"mix_stream", "mix_direct"} {
		s.Equal([]uint64{299, 300, 701, 1201, 1202},
			messageSeqs(s.streamMessages(connId, name, "subjects=mix.a,mix.b&interval=-5")), name)
		s.Equal([]uint64{298, 299, 300},
			messageSeqs(s.streamMessages(connId, name, "subjects=mix.a&seq_start=1200&interval=-3")), name)
		s.Equal([]uint64{701},
			messageSeqs(s.streamMessages(connId, name, "subjects=mix.b&interval=-3")), name)
		s.Equal([]uint64{300, 701, 1201},
			messageSeqs(s.streamMessages(connId, name, "subjects=mix.a,mix.b&seq_start=300&interval=3")), name)
		s.streamMessages(connId, name, "subjects=mix.none&interval=-3").Length().IsEqual(0)
		s.ensureNoNuiConsumersPending(connId, name)
	}
}

func (s *NuiTestSuite) TestStreamMessagesBatch() {
	connId := s.defaultConn()
	const subject = "orders.source-a.2024-01-15"

	// seq 1-3000 match, 3001-6300 are noise.
	s.directStream("batch_stream", subject, "noise")
	s.publishN(subject, 3000)
	s.publishN("noise", 3300)

	list := func(query string, maxRequests int) []uint64 {
		requests := s.countRequests("$JS.API.DIRECT.GET.batch_stream.>")
		batches := s.countRequests("$JS.API.DIRECT.GET.batch_stream")
		seqs := messageSeqs(s.streamMessages(connId, "batch_stream", query))
		s.LessOrEqual(requests()+batches(), maxRequests, query)
		return seqs
	}
	seqRange := func(from, to uint64) []uint64 {
		seqs := []uint64{}
		for seq := from; seq <= to; seq++ {
			seqs = append(seqs, seq)
		}
		return seqs
	}

	s.Equal(seqRange(6251, 6300), list("interval=-50", 1))
	s.Equal(seqRange(1, 50), list("seq_start=1&interval=50", 1))
	// more than one batch
	s.Equal(seqRange(1, 1200), list("seq_start=1&interval=1200&subjects="+subject, 3))
	// far from the end: first window, a few rounds of counts, located window
	s.Equal(seqRange(2951, 3000), list("interval=-50&subjects="+subject, 50))
	s.Equal(seqRange(2951, 3000), list("interval=-50&subjects=orders.*.>", 50))
	// the same message matches both subjects
	s.Equal(seqRange(2951, 3000), list("interval=-50&subjects=orders.>,"+subject, 100))
	s.Empty(list("interval=-50&subjects=none", 15))
	s.Empty(list("seq_start=3001&interval=50&subjects="+subject, 1))

	// batch bookkeeping doesn't leak in the message headers
	headers := s.streamMessages(connId, "batch_stream", "interval=-2").Value(0).Object().Value("headers").Object()
	headers.NotContainsKey("Nats-Num-Pending")
	headers.NotContainsKey("Nats-Last-Sequence")

	time.Sleep(1100 * time.Millisecond)
	now := time.Now().UTC().Format(time.RFC3339)
	later := time.Now().UTC().Add(time.Hour).Format(time.RFC3339)
	s.publishN(subject, 3)
	s.Equal(seqRange(6301, 6303), list("interval=50&start_time="+now, 2))
	s.Empty(list("interval=50&start_time="+later, 1))
	s.ensureNoNuiConsumersPending(connId, "batch_stream")
}

func (s *NuiTestSuite) TestStreamMessagesBatchBackwardAcrossGaps() {
	connId := s.defaultConn()

	// Clusters of a rare subject, far from each other:
	// seq 1-300 rare, 301-6300 noise, 6301-6303 rare, 6304-8303 noise
	s.directStream("gap_stream", "rare", "noise")
	s.publishN("rare", 300)
	s.publishN("noise", 6000)
	s.publishN("rare", 3)
	s.publishN("noise", 2000)

	batches := s.countRequests("$JS.API.DIRECT.GET.gap_stream")
	seqs := messageSeqs(s.streamMessages(connId, "gap_stream", "interval=-50&subjects=rare"))
	s.LessOrEqual(batches(), 50)
	s.Require().Len(seqs, 50)
	s.Equal(uint64(254), seqs[0])
	s.Equal(uint64(300), seqs[46])
	s.Equal([]uint64{6301, 6302, 6303}, seqs[47:])

	// Evenly spread matches must not cost a request each: 1 every 40.
	s.directStream("spread_stream", "spread.rare", "spread.noise")
	for i := 0; i < 100; i++ {
		s.publishSubjects("spread.rare")
		s.publishN("spread.noise", 39)
	}
	batches = s.countRequests("$JS.API.DIRECT.GET.spread_stream")
	seqs = messageSeqs(s.streamMessages(connId, "spread_stream", "interval=-50&subjects=spread.rare"))
	s.LessOrEqual(batches(), 50)
	s.Require().Len(seqs, 50)
	s.Equal(uint64(50*40+1), seqs[0])
	s.Equal(uint64(99*40+1), seqs[49])
}

// Compares the pages of streams made of random clusters with the expected ones.
func (s *NuiTestSuite) TestStreamMessagesRandomPages() {
	connId := s.defaultConn()
	rnd := rand.New(rand.NewPCG(1, 2))
	clusters := []int{1, 3, 40, 700}

	s.emptyStream("rnd_single", "single.*")
	s.directStream("rnd_batch", "batch.*")
	bySeq := []string{""}
	for len(bySeq) < 4000 {
		name := []string{"a", "b", "c"}[rnd.IntN(3)]
		for range 1 + rnd.IntN(clusters[rnd.IntN(len(clusters))]) {
			bySeq = append(bySeq, name)
			s.publishSubjects("single."+name, "batch."+name)
		}
	}
	last := len(bySeq) - 1
	for _, i := range rnd.Perm(last)[:100] {
		s.deleteSeqs("rnd_single", uint64(i+1))
		s.deleteSeqs("rnd_batch", uint64(i+1))
		bySeq[i+1] = ""
	}

	for range 150 {
		names := []string{"a", "b", "c"}
		rnd.Shuffle(len(names), func(i, j int) { names[i], names[j] = names[j], names[i] })
		names = names[:1+rnd.IntN(2)]
		start, limit := 1+rnd.IntN(last), 1+rnd.IntN(60)

		backward, forward := []uint64{}, []uint64{}
		for seq := start; seq >= 1 && len(backward) < limit; seq-- {
			if slices.Contains(names, bySeq[seq]) {
				backward = append(backward, uint64(seq))
			}
		}
		slices.Reverse(backward)
		for seq := start; seq <= last && len(forward) < limit; seq++ {
			if slices.Contains(names, bySeq[seq]) {
				forward = append(forward, uint64(seq))
			}
		}
		for _, kind := range []string{"single", "batch"} {
			query := fmt.Sprintf("seq_start=%d&subjects=%s.%s", start, kind, strings.Join(names, ","+kind+"."))
			s.Equal(backward, messageSeqs(s.streamMessages(connId, "rnd_"+kind, fmt.Sprintf("%s&interval=-%d", query, limit))), query)
			s.Equal(forward, messageSeqs(s.streamMessages(connId, "rnd_"+kind, fmt.Sprintf("%s&interval=%d", query, limit))), query)
		}
	}
}

func (s *NuiTestSuite) TestStreamMessagesBatchLimitedByBytes() {
	connId := s.defaultConn()
	_, err := s.js.CreateStream(s.ctx, jetstream.StreamConfig{
		Name:        "big_stream",
		Subjects:    []string{"big"},
		Storage:     jetstream.FileStorage,
		AllowDirect: true,
	})
	s.Require().NoError(err)
	// file storage outlives the test server
	defer s.js.DeleteStream(s.ctx, "big_stream")
	payload := make([]byte, 512*1024)
	for i := 0; i < 20; i++ {
		_, err := s.js.Publish(s.ctx, "big", payload)
		s.Require().NoError(err)
	}

	// 10MB don't fit in one batch: the listing must go on, not stop short.
	seqs := messageSeqs(s.streamMessages(connId, "big_stream", "seq_start=1&interval=20"))
	s.Len(seqs, 20)
}

func (s *NuiTestSuite) TestStreamMessagesDelete() {
	e := s.e
	connId := s.defaultConn()
	s.filledStreamMultiSub("stream1", "sub1", "sub2")

	//delete a message
	e.DELETE("/api/connection/" + connId + "/stream/stream1/messages/1").
		Expect().Status(http.StatusOK)

	// ensure message is deleted
	e.GET("/api/connection/" + connId + "/stream/stream1/messages").
		Expect().Status(http.StatusOK).JSON().Array().Length().IsEqual(14)

	s.ensureNoNuiConsumersPending(connId, "stream1")

}

func (s *NuiTestSuite) TestKvRest() {
	e := s.e
	connId := s.defaultConn()
	s.filledKvs("bucket1")
	s.filledKvs("bucket2")

	// get existing buckets
	r := e.GET("/api/connection/" + connId + "/kv").Expect()
	r.Status(http.StatusOK).JSON().Array().Length().IsEqual(2)
	r.JSON().Array().Value(0).Object().Value("bucket").String().IsEqual("bucket1")
	r.JSON().Array().Value(0).Object().Value("values").Number().IsEqual(10)
	r.JSON().Array().Value(0).Object().Value("history").Number().IsEqual(5)
	r.JSON().Array().Value(0).Object().Value("config").IsNull()

	// get existing bucket
	r = e.GET("/api/connection/" + connId + "/kv/bucket1").Expect()
	r.Status(http.StatusOK)
	r.JSON().Object().Value("bucket").String().IsEqual("bucket1")
	r.JSON().Object().Value("config").NotNull()

	// create a new bucket
	e.POST("/api/connection/" + connId + "/kv").
		WithBytes([]byte(`{"bucket": "bucket3", "storage": "memory"}`)).
		Expect().Status(http.StatusOK).JSON().Object().Value("bucket").String().IsEqual("bucket3")

	// get new bucket
	e.GET("/api/connection/" + connId + "/kv/bucket3").Expect().
		JSON().Object().Value("bucket").String().IsEqual("bucket3")

	// update the new bucket
	r = e.POST("/api/connection/" + connId + "/kv/bucket3").
		WithBytes([]byte(`{"bucket": "bucket3", "storage": "memory", "ttl": 2000000000}`)).
		Expect()
	r.JSON().Object().Value("bucket").String().IsEqual("bucket3")
	r.JSON().Object().Value("ttl").Number().IsEqual(2000000000)

	//delete new bucket
	e.DELETE("/api/connection/" + connId + "/kv/bucket3").Expect().Status(http.StatusOK)

	// get deleted bucket gives 404
	e.GET("/api/connection/" + connId + "/kv/bucket3").Expect().Status(http.StatusNotFound)

	// list and delete of a missing bucket stay 404
	e.GET("/api/connection/" + connId + "/kv/bucket3/key").Expect().Status(http.StatusNotFound)
	e.DELETE("/api/connection/" + connId + "/kv/bucket3").Expect().Status(http.StatusNotFound)
	e.GET("/api/connection/no-such-connection/kv/bucket1/key").Expect().Status(http.StatusUnprocessableEntity)

	// list bucket keys
	r = e.GET("/api/connection/" + connId + "/kv/bucket1/key").Expect()
	r.Status(http.StatusOK).JSON().Array().Length().IsEqual(10)
	r.JSON().Array().Value(0).Object().Value("key").IsEqual("key1")
	r.JSON().Array().Value(0).Object().Value("payload").IsNull()
	r.JSON().Array().Value(0).Object().Value("last_update").NotNull()
	r.JSON().Array().Value(0).Object().Value("operation").String().IsEqual("KeyValuePutOp")
	r.JSON().Array().Value(0).Object().Value("revision").Number().IsEqual(1)
	r.JSON().Array().Value(0).Object().Value("is_deleted").Boolean().IsFalse()

}

func (s *NuiTestSuite) TestKvEntriesRest() {
	e := s.e
	connId := s.defaultConn()
	s.filledKvs("bucket1")

	//get key
	r := e.GET("/api/connection/" + connId + "/kv/bucket1/key/key1").Expect().Status(http.StatusOK)
	r.JSON().Object().Value("payload").String().IsEqual("dmFsdWUx")
	r.JSON().Object().Value("history").Array().Length().IsEqual(1)

	// put key
	r = e.POST("/api/connection/" + connId + "/kv/bucket1/key/key1").
		WithBytes([]byte(`{"payload": "dmFsdWUy"}`)).Expect().Status(http.StatusOK)
	r.JSON().Object().Value("payload").String().IsEqual("dmFsdWUy")
	r.JSON().Object().Value("history").IsNull()

	//delete key
	e.DELETE("/api/connection/" + connId + "/kv/bucket1/key/key1").Expect().Status(http.StatusNoContent)
	r = e.GET("/api/connection/" + connId + "/kv/bucket1/key/key1").Expect().Status(http.StatusOK)
	// history have 1 create, 1 update and 1 delete
	r.JSON().Object().Value("history").Array().Length().IsEqual(3)
	r.JSON().Object().Value("operation").String().IsEqual("KeyValueDeleteOp")

	// purge key
	e.POST("/api/connection/" + connId + "/kv/bucket1/key/key1/purge").Expect().Status(http.StatusNoContent)
	e.GET("/api/connection/" + connId + "/kv/bucket1/key/key1").Expect().
		JSON().Object().Value("history").Array().Length().IsEqual(1)

	// create key with TTL
	ttl := 1 * time.Second
	request := []byte(fmt.Sprintf(`{"payload": "dmFsdWUy", "ttl": %d}`, ttl))
	r = e.POST("/api/connection/" + connId + "/kv/bucket1/key/key_with_ttl").
		WithBytes(request).Expect().Status(http.StatusOK)

	// check that key is created and then removed after ttl
	e.GET("/api/connection/" + connId + "/kv/bucket1/key/key_with_ttl").Expect().Status(http.StatusOK)
	s.Require().EventuallyWithT(func(c *assert.CollectT) {
		r = e.GET("/api/connection/" + connId + "/kv/bucket1/key/key_with_ttl").Expect()
		assert.Equal(c, r.Raw().StatusCode, http.StatusOK)
	}, 5*time.Second, 100*time.Millisecond)
}

func (s *NuiTestSuite) TestObjRest() {
	e := s.e
	connId := s.defaultConn()
	s.filledObjs("bucket1")
	s.filledObjs("bucket2")

	// get existing buckets
	r := e.GET("/api/connection/" + connId + "/obj").Expect()
	r.Status(http.StatusOK).JSON().Array().Length().IsEqual(2)
	r.JSON().Array().Value(0).Object().Value("bucket").String().IsEqual("bucket1")
	r.JSON().Array().Value(0).Object().Value("storage_type").String().IsEqual("memory")
	r.JSON().Array().Value(0).Object().Value("replicas").Number().IsEqual(1)
	r.JSON().Array().Value(0).Object().Value("sealed").Boolean().IsFalse()
	r.JSON().Array().Value(0).Object().Value("compressed").Boolean().IsFalse()
	r.JSON().Array().Value(0).Object().Value("backing_store").String().IsEqual("JetStream")
	r.JSON().Array().Value(0).Object().Value("size").Number().Gt(0)
	r.JSON().Array().Value(0).Object().Value("ttl").Number().IsEqual(0)
	r.JSON().Array().Value(0).Object().Value("config").IsNull()

	// get existing bucket
	r = e.GET("/api/connection/" + connId + "/obj/bucket1").Expect()
	r.Status(http.StatusOK)
	r.JSON().Object().Value("bucket").String().IsEqual("bucket1")
	r.JSON().Object().Value("config").NotNull()
	r.JSON().Object().Value("config").Object().Value("bucket").String().IsEqual("bucket1")
	r.JSON().Object().Value("config").Object().Value("storage").String().IsEqual("memory")

	// create a new bucket
	e.POST("/api/connection/" + connId + "/obj").
		WithBytes([]byte(`{"bucket": "bucket3", "storage": "memory"}`)).
		Expect().Status(http.StatusOK).JSON().Object().Value("bucket").String().IsEqual("bucket3")

	// get new bucket
	e.GET("/api/connection/" + connId + "/obj/bucket3").Expect().
		JSON().Object().Value("bucket").String().IsEqual("bucket3")

	// update the new bucket
	r = e.POST("/api/connection/" + connId + "/obj/bucket3").
		WithBytes([]byte(`{"bucket": "bucket3", "storage": "memory", "max_age": 2000000000}`)).
		Expect()
	r.JSON().Object().Value("bucket").String().IsEqual("bucket3")
	r.JSON().Object().Value("ttl").Number().IsEqual(2000000000)

	// delete new bucket
	e.DELETE("/api/connection/" + connId + "/obj/bucket3").Expect().Status(http.StatusOK)

	// get deleted bucket gives 404
	e.GET("/api/connection/" + connId + "/obj/bucket3").Expect().Status(http.StatusNotFound)

	// list bucket objects
	r = e.GET("/api/connection/" + connId + "/obj/bucket1/object").Expect()
	r.Status(http.StatusOK).JSON().Array().Length().IsEqual(10)
	obj1 := r.JSON().Array().Find(func(_ int, v *httpexpect.Value) bool {
		return v.Object().Value("name").String().Raw() == "obj1"
	}).Object()
	obj1.Value("bucket").String().IsEqual("bucket1")
	obj1.Value("size").Number().IsEqual(6)
	obj1.Value("chunks").Number().IsEqual(1)
	obj1.Value("digest").String().NotEmpty()
	obj1.Value("nuid").String().NotEmpty()
	obj1.Value("mtime").String().NotEqual("0001-01-01T00:00:00Z")
	obj1.NotContainsKey("deleted")
}

func (s *NuiTestSuite) TestObjEntriesRest() {
	e := s.e
	connId := s.defaultConn()
	s.filledObjs("bucket1")

	// list objects
	r := e.GET("/api/connection/" + connId + "/obj/bucket1/object").Expect().Status(http.StatusOK)
	r.JSON().Array().Length().IsEqual(10)
	listed := r.JSON().Array().Find(func(_ int, v *httpexpect.Value) bool {
		return v.Object().Value("name").String().Raw() == "obj1"
	}).Object()
	listed.Value("bucket").String().IsEqual("bucket1")
	listed.Value("size").Number().IsEqual(6)
	listed.Value("chunks").Number().IsEqual(1)
	listed.NotContainsKey("deleted")

	// show object
	r = e.GET("/api/connection/" + connId + "/obj/bucket1/object/obj1").Expect().Status(http.StatusOK)
	r.JSON().Object().Value("name").String().IsEqual("obj1")
	r.JSON().Object().Value("bucket").String().IsEqual("bucket1")
	r.JSON().Object().Value("size").Number().IsEqual(6)
	r.JSON().Object().Value("chunks").Number().IsEqual(1)
	r.JSON().Object().Value("digest").String().NotEmpty()
	r.JSON().Object().Value("nuid").String().NotEmpty()
	r.JSON().Object().Value("mtime").String().NotEqual("0001-01-01T00:00:00Z")
	r.JSON().Object().NotContainsKey("deleted")

	// delete object
	e.DELETE("/api/connection/" + connId + "/obj/bucket1/object/obj1").Expect().Status(http.StatusOK)

	// deleted object is hidden unless show_deleted is set
	r = e.GET("/api/connection/" + connId + "/obj/bucket1/object").Expect().Status(http.StatusOK)
	r.JSON().Array().Length().IsEqual(9)
	names := make([]string, 0)
	for _, v := range r.JSON().Array().Iter() {
		names = append(names, v.Object().Value("name").String().Raw())
	}
	s.NotContains(names, "obj1")
	e.GET("/api/connection/" + connId + "/obj/bucket1/object/obj1").Expect().Status(http.StatusNotFound)

	r = e.GET("/api/connection/"+connId+"/obj/bucket1/object").
		WithQuery("show_deleted", "true").
		Expect().Status(http.StatusOK)
	r.JSON().Array().Length().IsEqual(10)
	deleted := r.JSON().Array().Find(func(_ int, v *httpexpect.Value) bool {
		return v.Object().Value("name").String().Raw() == "obj1"
	}).Object()
	deleted.Value("deleted").Boolean().IsTrue()
	deleted.Value("size").Number().IsEqual(0)

	r = e.GET("/api/connection/"+connId+"/obj/bucket1/object/obj1").
		WithQuery("show_deleted", "true").
		Expect().Status(http.StatusOK)
	r.JSON().Object().Value("name").String().IsEqual("obj1")
	r.JSON().Object().Value("deleted").Boolean().IsTrue()
	r.JSON().Object().Value("bucket").String().IsEqual("bucket1")
}

func (s *NuiTestSuite) TestEmptyObjEntriesRest() {
	e := s.e
	connId := s.defaultConn()
	s.emptyObjs("empty-bucket")
	s.emptyKvs("kv-only-bucket")

	e.GET("/api/connection/" + connId + "/obj/empty-bucket/object").
		Expect().Status(http.StatusOK).JSON().Array().IsEmpty()
	e.GET("/api/connection/" + connId + "/obj/kv-only-bucket/object").
		Expect().Status(http.StatusOK).JSON().Array().IsEmpty()
}

func (s *NuiTestSuite) TestUpdateObjInfoRest() {
	e := s.e
	connId := s.defaultConn()
	s.filledObjs("bucket1")

	before := e.GET("/api/connection/" + connId + "/obj/bucket1/object/obj1").
		Expect().Status(http.StatusOK).JSON().Object()
	digest := before.Value("digest").String().Raw()
	nuid := before.Value("nuid").String().Raw()

	updated := e.POST("/api/connection/" + connId + "/obj/bucket1/object/obj1").
		WithBytes([]byte(`{
			"name": "obj1",
			"description": "updated description",
			"metadata": {"env": "test"},
			"headers": {"X-Custom": ["a"]}
		}`)).
		Expect().Status(http.StatusOK).JSON().Object()
	updated.Value("name").String().IsEqual("obj1")
	updated.Value("bucket").String().IsEqual("bucket1")
	updated.Value("description").String().IsEqual("updated description")
	updated.Value("metadata").Object().Value("env").String().IsEqual("test")
	updated.Value("headers").Object().Value("X-Custom").Array().Value(0).String().IsEqual("a")
	updated.Value("size").Number().IsEqual(6)
	updated.Value("chunks").Number().IsEqual(1)
	updated.Value("digest").String().IsEqual(digest)
	updated.Value("nuid").String().IsEqual(nuid)

	got := e.GET("/api/connection/" + connId + "/obj/bucket1/object/obj1").
		Expect().Status(http.StatusOK).JSON().Object()
	got.Value("description").String().IsEqual("updated description")
	got.Value("metadata").Object().Value("env").String().IsEqual("test")
	got.Value("headers").Object().Value("X-Custom").Array().Value(0).String().IsEqual("a")
	got.Value("digest").String().IsEqual(digest)
	got.Value("nuid").String().IsEqual(nuid)

	renamed := e.POST("/api/connection/" + connId + "/obj/bucket1/object/obj1").
		WithBytes([]byte(`{
			"name": "obj1-renamed",
			"description": "renamed",
			"metadata": {"env": "test"}
		}`)).
		Expect().Status(http.StatusOK).JSON().Object()
	renamed.Value("name").String().IsEqual("obj1-renamed")
	renamed.Value("description").String().IsEqual("renamed")
	renamed.Value("nuid").String().IsEqual(nuid)
	renamed.Value("digest").String().IsEqual(digest)
	renamed.NotContainsKey("headers")

	e.GET("/api/connection/" + connId + "/obj/bucket1/object/obj1").
		Expect().Status(http.StatusNotFound)
	e.GET("/api/connection/" + connId + "/obj/bucket1/object/obj1-renamed").
		Expect().Status(http.StatusOK).JSON().Object().
		Value("description").String().IsEqual("renamed")

	listed := e.GET("/api/connection/" + connId + "/obj/bucket1/object").
		Expect().Status(http.StatusOK).JSON().Array()
	listed.Length().IsEqual(10)
	names := make([]string, 0)
	for _, v := range listed.Iter() {
		names = append(names, v.Object().Value("name").String().Raw())
	}
	s.NotContains(names, "obj1")
	s.Contains(names, "obj1-renamed")

	e.POST("/api/connection/" + connId + "/obj/bucket1/object/missing").
		WithBytes([]byte(`{"name":"missing"}`)).
		Expect().Status(http.StatusNotFound)
	e.POST("/api/connection/" + connId + "/obj/missing/object/obj2").
		WithBytes([]byte(`{"name":"obj2"}`)).
		Expect().Status(http.StatusNotFound)
	e.POST("/api/connection/" + connId + "/obj/bucket1/object/obj2").
		WithBytes([]byte(`{`)).
		Expect().Status(http.StatusUnprocessableEntity)
}

func (s *NuiTestSuite) TestObjContentRest() {
	e := s.e
	connId := s.defaultConn()
	s.filledObjs("bucket1")

	// Download the content of an existing object
	e.GET("/api/connection/" + connId + "/obj/bucket1/object/obj1/content").
		Expect().Status(http.StatusOK).Body().IsEqual("value1")

	// create a new object with a multipart upload
	payload := []byte{0x00, 0x01, 0xff, 'h', 'i'}
	s.uploadObj(connId, "bucket1", "note", payload).Status(http.StatusOK)

	// check that the object info is correct and the content matches
	info := e.GET("/api/connection/" + connId + "/obj/bucket1/object/note").
		Expect().Status(http.StatusOK).JSON().Object()
	info.Value("name").String().IsEqual("note")
	info.Value("bucket").String().IsEqual("bucket1")
	info.Value("size").Number().IsEqual(len(payload))

	// check that object headers are returned as the download Content-Type
	e.POST("/api/connection/" + connId + "/obj/bucket1/object/note").
		WithBytes([]byte(`{"name":"note","headers":{"Content-Type":["image/jpeg"]}}`)).
		Expect().Status(http.StatusOK)
	e.GET("/api/connection/" + connId + "/obj/bucket1/object/note/content").
		Expect().Status(http.StatusOK).
		Header("Content-Type").IsEqual("image/jpeg")

	// check that the uploaded content matches
	e.GET("/api/connection/" + connId + "/obj/bucket1/object/note/content").
		Expect().Status(http.StatusOK).Body().IsEqual(string(payload))

	// a later upload replaces the bytes
	s.uploadObj(connId, "bucket1", "note", []byte("replaced")).Status(http.StatusOK)
	e.GET("/api/connection/" + connId + "/obj/bucket1/object/note/content").
		Expect().Status(http.StatusOK).Body().IsEqual("replaced")
	e.GET("/api/connection/" + connId + "/obj/bucket1/object/note").
		Expect().Status(http.StatusOK).JSON().Object().Value("size").Number().IsEqual(8)

	// test that missing objects return 404
	e.GET("/api/connection/" + connId + "/obj/bucket1/object/missing/content").
		Expect().Status(http.StatusNotFound)
	e.GET("/api/connection/" + connId + "/obj/missing/object/obj1/content").
		Expect().Status(http.StatusNotFound)
	s.uploadObj(connId, "bucket1", "note", nil).Status(http.StatusUnprocessableEntity)
}

func (s *NuiTestSuite) TestCreateObjOnFirstUploadRest() {
	e := s.e
	connId := s.defaultConn()
	const bucket = "lazy-bucket"
	_ = s.js.DeleteObjectStore(s.ctx, bucket)
	defer func() {
		_ = s.js.DeleteObjectStore(s.ctx, bucket)
	}()
	s.emptyKvs(bucket)

	e.GET("/api/connection/" + connId + "/obj/" + bucket + "/object").
		Expect().Status(http.StatusOK).JSON().Array().IsEmpty()

	payload := []byte("first upload")
	s.uploadObj(connId, bucket, "note.txt", payload).Status(http.StatusOK)

	e.GET("/api/connection/" + connId + "/obj/" + bucket).Expect().
		Status(http.StatusOK).JSON().Object().Value("bucket").IsEqual(bucket)
	e.GET("/api/connection/" + connId + "/obj/" + bucket + "/object").
		Expect().Status(http.StatusOK).JSON().Array().Length().IsEqual(1)
	e.GET("/api/connection/" + connId + "/obj/" + bucket + "/object/note.txt").
		Expect().Status(http.StatusOK).JSON().Object().
		Value("size").Number().IsEqual(len(payload))
	e.GET("/api/connection/" + connId + "/obj/" + bucket + "/object/note.txt/content").
		Expect().Status(http.StatusOK).Body().IsEqual(string(payload))
}

func (s *NuiTestSuite) TestInvalidUploadDoesNotCreateObjStoreRest() {
	e := s.e
	connId := s.defaultConn()
	const bucket = "invalid-lazy-bucket"

	s.uploadObj(connId, bucket, "note.txt", nil).Status(http.StatusUnprocessableEntity)
	e.GET("/api/connection/" + connId + "/obj/" + bucket).
		Expect().Status(http.StatusNotFound)
}

// uploadObj posts a multipart body. A nil payload sends no file field.
// The suite client locks Content-Type to application/json, so this uses its own client.
func (s *NuiTestSuite) uploadObj(connId, bucket, object string, payload []byte) *httpexpect.Response {
	req := httpexpect.Default(s.T(), s.nuiHost()).
		POST("/api/connection/" + connId + "/obj/" + bucket + "/object/" + object + "/content").
		WithMultipart()
	if payload != nil {
		req = req.WithFileBytes("payload", object, payload)
	}
	return req.Expect()
}

func (s *NuiTestSuite) TestRequestResponseRest() {
	connId := s.defaultConn()

	// create a subscription with s.nc that wait for requests and say "hi" as response
	var reqPayload []byte
	var reqHeaders nats.Header
	sub, _ := s.nc.Subscribe("request_sub", func(m *nats.Msg) {
		reqPayload = m.Data
		reqHeaders = m.Header
		replyMsg := nats.NewMsg(m.Reply)
		replyMsg.Data = []byte("hi")
		replyMsg.Header = nats.Header{
			"reply_key1": []string{"val1", "val2"},
		}
		err := m.RespondMsg(replyMsg)
		s.NoError(err)
	})

	time.Sleep(10 * time.Millisecond)

	// send request and read response via nui rest
	// payload is base64 encoded "req"
	reqPayload = []byte(`{"subject": "request_sub", "payload": "cmVx", "headers": {"key1": ["val1", "val2"]}}`)
	r := s.e.POST("/api/connection/" + connId + "/request").
		WithBytes(reqPayload).
		Expect()
	r.Status(http.StatusOK)
	r.JSON().Object().Value("subject").NotEqual("")
	r.JSON().Object().Value("payload").String().IsEqual("aGk=")
	r.JSON().Object().Value("headers").Object().Value("reply_key1").Array().IsEqual([]string{"val1", "val2"})
	r.JSON()

	// expect that request have correct payload and headers
	expectedHeaders := nats.Header{
		"key1": []string{"val1", "val2"},
	}

	s.Require().EventuallyWithT(func(c *assert.CollectT) {
		assert.Equal(c, []byte("req"), reqPayload)
		assert.Equal(c, expectedHeaders, reqHeaders)
	}, 5*time.Second, 100*time.Millisecond)
	// test timeout of request

	// recreate the req handler sub with delay
	err := sub.Unsubscribe()
	s.NoError(err)
	sub, _ = s.nc.Subscribe("request_sub", func(m *nats.Msg) {
		fmt.Printf("Received request\n %v\n", m)
		time.Sleep(150 * time.Millisecond)
		err := m.Respond(nil)
		s.NoError(err)
	})
	defer sub.Unsubscribe()

	reqFormat := `{"subject": "request_sub", "payload": "cmVx", "timeout_ms": %d}`
	r = s.e.POST("/api/connection/" + connId + "/request").
		WithBytes([]byte(fmt.Sprintf(reqFormat, 200))).
		Expect().Status(http.StatusOK)
	r.Status(http.StatusOK)

	r = s.e.POST("/api/connection/" + connId + "/request").
		WithBytes([]byte(fmt.Sprintf(reqFormat, 100))).
		Expect().Status(http.StatusRequestTimeout)

	//timeout to ensure that the response is sent with no error, but after the timeout
	time.Sleep(100 * time.Millisecond)

}

func (s *NuiTestSuite) TestPubSubWs() {
	connId := s.defaultConn()

	// open the 2 ws
	ws := s.ws("/ws/sub", "id="+connId)
	ws2 := s.ws("/ws/sub", "id="+connId)
	defer ws.Disconnect()
	defer ws2.Disconnect()

	// both ws subscribe to sub1
	ws.WriteText(`{"type": "subscriptions_req", "payload": {"subjects": ["sub1"]}}`)
	ws2.WriteText(`{"type": "subscriptions_req", "payload": {"subjects": ["sub1"]}}`)
	time.Sleep(10 * time.Millisecond)

	// publish on sub1 via rest
	s.e.POST("/api/connection/" + connId + "/messages/publish").
		WithBytes([]byte(`{"subject": "sub1", "payload": "aGk=", "headers": {"key1": ["val1", "val2"]}}`)).
		Expect().Status(http.StatusOK)

	// both ws receive the connected event and the message published
	ws.WithReadTimeout(500 * time.Millisecond).Expect().Body().Contains("connected")
	r := ws.WithReadTimeout(500 * time.Millisecond).Expect().JSON().Object().Value("payload").Object()
	r.Value("subject").String().IsEqual("sub1")
	r.Value("payload").String().IsEqual("aGk=")
	r.Value("headers").Object().Value("key1").Array().IsEqual([]string{"val1", "val2"})
	// received at is 0-value in core nats message
	r.Value("received_at").IsEqual("0001-01-01T00:00:00Z")

	ws2.WithReadTimeout(500 * time.Millisecond).Expect().Body().Contains("connected")
	ws2.WithReadTimeout(500 * time.Millisecond).Expect().Body().Contains("aGk=")
}

func (s *NuiTestSuite) TestHeadersOnSub() {
	connId := s.defaultConn()

	// open the ws
	ws := s.ws("/ws/sub", "id="+connId)
	defer ws.Disconnect()

	// ws subscribe to sub1
	ws.WriteText(`{"type": "subscriptions_req", "payload": {"subjects": ["sub1"]}}`)
	time.Sleep(10 * time.Millisecond)

	// create headers
	headers := nats.Header{
		"header1": []string{"value1"},
		"header2": []string{"value2", "value3"},
	}

	// publish on sub1 via nats client with headers
	err := s.nc.PublishMsg(&nats.Msg{
		Subject: "sub1",
		Data:    []byte("hi"),
		Header:  headers,
	})
	s.NoError(err)

	// ws receive the connected event and the message published
	ws.WithReadTimeout(500 * time.Millisecond).Expect().Body().Contains("connected")
	r := ws.WithReadTimeout(500 * time.Millisecond).Expect().JSON().Object().Value("payload").Object()
	r.Value("subject").String().IsEqual("sub1")
	r.Value("payload").String().IsEqual("aGk=")
	r.Value("headers").Object().Value("header1").Array().Value(0).String().IsEqual("value1")
	r.Value("headers").Object().Value("header2").Array().Value(0).String().IsEqual("value2")
	r.Value("headers").Object().Value("header2").Array().Value(1).String().IsEqual("value3")

}

func (s *NuiTestSuite) TestConnectionEventsWs() {
	s.stopNatsServer()
	time.Sleep(10 * time.Millisecond)
	connId := s.defaultConn()

	// open the ws
	ws := s.ws("/ws/sub", "id="+connId)
	defer ws.Disconnect()

	// server is not started so ws receive the disconnected event
	ws.WithReadTimeout(200 * time.Millisecond).Expect().Body().Contains("disconnected")

	s.startNatsServer()

	// now connected event is fired
	ws.WithReadTimeout(5000 * time.Millisecond).Expect().Body().Contains("connected")

	// open a second ws and check that it receive only the connected event
	ws2 := s.ws("/ws/sub", "id="+connId)
	defer ws2.Disconnect()
	ws2.WithReadTimeout(200 * time.Millisecond).Expect().Body().Contains("connected")

	// shutdown the server and check that both ws receive the disconnected event
	s.stopNatsServer()
	ws.WithReadTimeout(200 * time.Millisecond).Expect().Body().Contains("disconnected")
	ws2.WithReadTimeout(200 * time.Millisecond).Expect().Body().Contains("disconnected")
}

func (s *NuiTestSuite) TestMetrics() {

	metricsConnPayload := `{
			"name": "sys", 
			"hosts": ["%s"], 
			"metrics": {
				"nats_source": {
					"active": true,
					"auth": {
						"active": true,
						"mode": "auth_user_password",
						"username": "sys",
						"password": "sys"
					}
				}
			}
		}`

	metricsConnId := s.newConnection(metricsConnPayload)

	// open the ws
	ws := s.ws("/ws/sub", "id="+metricsConnId)
	defer ws.Disconnect()

	// read first connected event
	ws.WithReadTimeout(200 * time.Millisecond).Expect().Body().Contains("connected")
	time.Sleep(10 * time.Millisecond)

	// ws subscribe to sub1
	ws.WriteText(`{"type": "metrics_req", "payload": {"enabled": true}}`)
	wr := ws.WithReadTimeout(2 * time.Second).Expect()

	wr.Body().Contains("varz")
	wr.Body().Contains("connz")

}

// TestMetricsWithTLS verifies metrics nats_source works when the connection uses TLS
// with handshake_first (regression for https://github.com/nats-nui/nui/issues/138).
// Server TLS is enabled only in this test; client TLS is set on the connection entity
// so the metrics admin connection must inherit tls_auth.
func (s *NuiTestSuite) TestMetricsWithTLS() {
	s.startNatsServer(testserver.WithTLS(
		insecureTLSCerts.serverCert,
		insecureTLSCerts.serverKey,
		insecureTLSCerts.caPath,
		true,
	))

	metricsConnPayload := fmt.Sprintf(`{
			"name": "sys-tls",
			"hosts": ["%%s"],
			"tls_auth": {
				"enabled": true,
				"cert_path": %q,
				"key_path": %q,
				"ca_path": %q,
				"handshake_first": true
			},
			"metrics": {
				"nats_source": {
					"active": true,
					"auth": {
						"active": true,
						"mode": "auth_user_password",
						"username": "sys",
						"password": "sys"
					}
				}
			}
		}`, insecureTLSCerts.clientCert, insecureTLSCerts.clientKey, insecureTLSCerts.caPath)

	metricsConnId := s.newConnection(metricsConnPayload)

	ws := s.ws("/ws/sub", "id="+metricsConnId)
	defer ws.Disconnect()

	ws.WithReadTimeout(2 * time.Second).Expect().Body().Contains("connected")
	time.Sleep(10 * time.Millisecond)

	ws.WriteText(`{"type": "metrics_req", "payload": {"enabled": true}}`)
	wr := ws.WithReadTimeout(3 * time.Second).Expect()

	wr.Body().Contains("varz")
	wr.Body().Contains("connz")
}

func (s *NuiTestSuite) TestProtoschemas() {
	e := s.e
	// get list of schemas
	r := e.GET("/api/proto").Expect().Status(http.StatusOK)
	array := r.JSON().Array()
	array.Length().Ge(2)

	// verify simple and simple2 are present
	schemaIDs := make([]string, 0)
	for _, val := range array.Iter() {
		schemaIDs = append(schemaIDs, val.Object().Value("id").String().Raw())
	}
	s.Contains(schemaIDs, "simple")
	s.Contains(schemaIDs, "simple2")

	// Get specific schema
	e.GET("/api/proto/simple").Expect().Status(http.StatusOK).
		JSON().Object().Value("id").String().Equal("simple")

	// Get schema content
	content := e.GET("/api/proto/simple/content").Expect().Status(http.StatusOK).Body().Raw()
	s.Contains(content, "package simple;")
}

func (s *NuiTestSuite) TestCddlschemas() {
	e := s.e
	r := e.GET("/api/cddl").Expect().Status(http.StatusOK)
	array := r.JSON().Array()
	array.Length().Ge(2)

	schemaIDs := make([]string, 0)
	for _, val := range array.Iter() {
		schemaIDs = append(schemaIDs, val.Object().Value("id").String().Raw())
	}
	s.Contains(schemaIDs, "simple")
	s.Contains(schemaIDs, "simple2")

	e.GET("/api/cddl/simple").Expect().Status(http.StatusOK).
		JSON().Object().Value("id").String().IsEqual("simple")

	res := e.GET("/api/cddl/simple/content").Expect().Status(http.StatusOK)
	res.Header("Content-Type").Contains("text/plain")
	s.Contains(res.Body().Raw(), "person")

	e.GET("/api/cddl/unknown").Expect().Status(http.StatusNotFound)
	e.GET("/api/cddl/unknown/content").Expect().Status(http.StatusNotFound)
}

func TestNuiTestSuite(t *testing.T) {
	suite.Run(t, new(NuiTestSuite))
}
