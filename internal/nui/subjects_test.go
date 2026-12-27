package nui

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strconv"
	"testing"
	"time"

	"github.com/nats-io/nats-server/v2/server"
	"github.com/nats-io/nats.go"
	"github.com/nats-io/nats.go/jetstream"
	"github.com/nats-nui/nui/internal/connection"
	"github.com/nats-nui/nui/internal/ws"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestValidateListenFilter(t *testing.T) {
	for _, filter := range []string{">", "*", "*.>", "*.*", "foo>bar", "orders.a*b", "orders.>", "orders.created", "foo.*.bar", "  orders  "} {
		assert.NoError(t, validateListenFilter(filter), filter)
	}
	for _, filter := range []string{"", "   ", "orders.> extra", "orders..created", ".orders", "orders.", "a.>.b"} {
		assert.ErrorIs(t, validateListenFilter(filter), errFilterInvalid, filter)
	}
}

func TestIsInternalSubject(t *testing.T) {
	assert.True(t, isInternalSubject("$SYS.SERVER.INFO"))
	assert.True(t, isInternalSubject("$JS.API.INFO"))
	assert.True(t, isInternalSubject("_INBOX.abc"))
	assert.False(t, isInternalSubject("orders.created"))
	assert.False(t, isInternalSubject("$KV.mybucket.key"))
	assert.False(t, isInternalSubject("$O.files.chunk"))
	assert.False(t, isInternalSubject("$SYSTEM.not-sys"))
}

func TestSubjectDiscoveryError(t *testing.T) {
	assert.Equal(t, "", subjectDiscoveryError(nil))
	assert.Equal(t, "interrupted", subjectDiscoveryError(context.Canceled))
	assert.Equal(t, "subject discovery failed", subjectDiscoveryError(errors.New("private-fixture.creds")))
	assert.Equal(t, "timed out", subjectDiscoveryError(context.DeadlineExceeded))
	assert.Equal(t, "not enabled on this server", subjectDiscoveryError(errors.New("nats: JetStream not enabled")))
	assert.Equal(t, "not allowed", subjectDiscoveryError(errors.New("nats: permissions violation")))
}

type testStreamList struct {
	infos []*jetstream.StreamInfo
	err   error
}

func (l testStreamList) Err() error { return l.err }
func (l testStreamList) Info() <-chan *jetstream.StreamInfo {
	ch := make(chan *jetstream.StreamInfo, len(l.infos))
	for _, info := range l.infos {
		ch <- info
	}
	close(ch)
	return ch
}

func TestCatalogPreservesLiteralAndWildcard(t *testing.T) {
	for _, subjects := range [][]string{{"orders", "orders.>"}, {"orders.>", "orders"}} {
		catalog := catalogFromLister(testStreamList{infos: []*jetstream.StreamInfo{{
			Config: jetstream.StreamConfig{Name: "ORDERS", Subjects: subjects},
		}}}, true)
		require.Len(t, catalog.Streams, 1)
		assert.Equal(t, []JetStreamSubject{
			{Subject: "orders", Pattern: "orders", Kind: kindPattern},
			{Subject: "orders.>", Pattern: "orders.>", Kind: kindPattern},
		}, catalog.Streams[0].Subjects)
	}
}

func TestSampleCoreCancelUnsubscribes(t *testing.T) {
	nc := testNATSConnection(t, nil)

	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan *CoreCatalog, 1)
	go func() {
		done <- sampleCoreLimited(ctx, nc, "probe.>", 5*time.Second, maxCoreSubjects, true)
	}()
	require.Eventually(t, func() bool { return nc.NumSubscriptions() == 1 }, time.Second, 10*time.Millisecond)

	cancel()
	select {
	case out := <-done:
		assert.Equal(t, "interrupted", out.Error)
		assert.Equal(t, 0, out.Heard)
	case <-time.After(500 * time.Millisecond):
		t.Fatal("listen did not return after cancel")
	}
	require.Eventually(t, func() bool { return nc.NumSubscriptions() == 0 }, time.Second, 10*time.Millisecond)
}

func TestSampleCoreSubjects(t *testing.T) {
	nc := testNATSConnection(t, nil)
	orders := CoreSubject{Subject: "orders.created", Count: 2}
	inbox := CoreSubject{Subject: "_INBOX.probe", Count: 1}
	for _, tc := range []struct {
		name, filter string
		discardSys   bool
		want         []CoreSubject
	}{
		{"match filter", "orders.>", false, []CoreSubject{orders}},
		{"hide system subjects", ">", true, []CoreSubject{orders}},
		{"include system subjects", ">", false, []CoreSubject{inbox, orders}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			ctx, cancel := context.WithTimeout(t.Context(), 2*time.Second)
			defer cancel()
			done := make(chan *CoreCatalog, 1)
			go func() {
				done <- sampleCoreLimited(ctx, nc, tc.filter, 200*time.Millisecond, maxCoreSubjects, tc.discardSys)
			}()
			require.Eventually(t, func() bool { return nc.NumSubscriptions() == 1 }, time.Second, time.Millisecond)
			for _, subject := range []string{orders.Subject, inbox.Subject, orders.Subject} {
				require.NoError(t, nc.Publish(subject, nil))
			}
			select {
			case out := <-done:
				require.Empty(t, out.Error)
				assert.Zero(t, out.Dropped)
				assert.Equal(t, len(tc.want), out.Heard)
				assert.Equal(t, tc.want, out.Subjects)
			case <-ctx.Done():
				t.Fatal("sample did not finish")
			}
		})
	}
}

func TestSampleCoreNotAllowed(t *testing.T) {
	acc := server.NewAccount("A")
	opts := &server.Options{
		Users: []*server.User{
			{Username: "limited", Password: "limited", Account: acc, Permissions: &server.Permissions{
				Subscribe: &server.SubjectPermission{Allow: []string{"orders.>"}},
			}},
		},
		Accounts: []*server.Account{acc},
	}
	ns := startTestNATS(t, opts)
	nc, err := nats.Connect(ns.ClientURL(), nats.UserInfo("limited", "limited"))
	require.NoError(t, err)
	defer nc.Close()

	out := sampleCoreLimited(context.Background(), nc, "secret.>", 200*time.Millisecond, maxCoreSubjects, true)
	assert.Equal(t, "not allowed", out.Error)
}

func TestSampleCoreReportsPendingByteLimit(t *testing.T) {
	nc := testNATSConnection(t, nil)
	done := make(chan *CoreCatalog, 1)
	go func() {
		done <- sampleCoreLimited(context.Background(), nc, "large.message", 5*time.Second, maxCoreSubjects, true)
	}()
	require.Eventually(t, func() bool { return nc.NumSubscriptions() == 1 }, time.Second, 10*time.Millisecond)
	require.NoError(t, nc.Publish("large.message", make([]byte, corePendingBytes+1)))
	require.NoError(t, nc.Flush())
	select {
	case sample := <-done:
		require.Equal(t, "too much traffic", sample.Error)
		require.Equal(t, 1, sample.Dropped)
		require.Empty(t, sample.Subjects)
	case <-time.After(time.Second):
		t.Fatal("dropped message left the sampler waiting for delivery")
	}
}

func TestSampleCoreStopsAtCatalogCap(t *testing.T) {
	nc := testNATSConnection(t, nil)

	const nameCap = 8
	done := make(chan *CoreCatalog, 1)
	go func() {
		done <- sampleCoreLimited(context.Background(), nc, "cap.>", 5*time.Second, nameCap, true)
	}()
	require.Eventually(t, func() bool { return nc.NumSubscriptions() == 1 }, time.Second, 10*time.Millisecond)

	start := time.Now()
	for i := 0; i < nameCap+20; i++ {
		require.NoError(t, nc.Publish("cap."+strconv.Itoa(i), []byte("x")))
	}
	require.NoError(t, nc.Flush())

	select {
	case out := <-done:
		require.True(t, out.Truncated, "error=%q heard=%d", out.Error, out.Heard)
		assert.Equal(t, nameCap, out.Heard)
		assert.Less(t, time.Since(start), time.Second)
	case <-time.After(2 * time.Second):
		t.Fatal("time-based listen did not return")
	}
	require.Eventually(t, func() bool { return nc.NumSubscriptions() == 0 }, time.Second, 10*time.Millisecond)
}

func TestCatalogFromInfosDiscardsSystemUnlessAsked(t *testing.T) {
	infos := []*jetstream.StreamInfo{{
		Config: jetstream.StreamConfig{Name: "MIXED", Subjects: []string{"$JS.API.>", "orders.>", "$KV.shop.>"}},
	}}
	hidden := catalogFromLister(testStreamList{infos: infos}, true)
	require.Len(t, hidden.Streams, 1)
	got := []string{}
	for _, s := range hidden.Streams[0].Subjects {
		got = append(got, s.Subject)
	}
	assert.Equal(t, []string{"$KV.shop.>", "orders.>"}, got)

	shown := catalogFromLister(testStreamList{infos: infos}, false)
	got = nil
	for _, s := range shown.Streams[0].Subjects {
		got = append(got, s.Subject)
	}
	assert.Equal(t, []string{"$JS.API.>", "$KV.shop.>", "orders.>"}, got)
}

func TestCatalogFromInfosKeepsPartialOnTimeout(t *testing.T) {
	infos := []*jetstream.StreamInfo{{
		Config: jetstream.StreamConfig{Name: "ORDERS", Subjects: []string{"orders.>"}},
	}}
	cat := catalogFromLister(testStreamList{infos: infos, err: context.DeadlineExceeded}, true)
	require.Equal(t, "timed out", cat.Error)
	assert.True(t, cat.Truncated)
	require.Len(t, cat.Streams, 1)
	assert.Equal(t, "ORDERS", cat.Streams[0].Name)
	require.Len(t, cat.Streams[0].Subjects, 1)
	assert.Equal(t, "orders.>", cat.Streams[0].Subjects[0].Subject)

	empty := catalogFromLister(testStreamList{err: context.DeadlineExceeded}, true)
	assert.Equal(t, "timed out", empty.Error)
	assert.False(t, empty.Truncated)
	assert.Empty(t, empty.Streams)
}

func TestJetStreamCatalogReportsStreamCap(t *testing.T) {
	infos := make([]*jetstream.StreamInfo, maxJSStreams+1)
	for i := range infos {
		infos[i] = &jetstream.StreamInfo{Config: jetstream.StreamConfig{Name: strconv.Itoa(i)}}
	}
	for _, count := range []int{maxJSStreams, maxJSStreams + 1} {
		catalog := catalogFromLister(testStreamList{infos: infos[:count]}, true)
		require.Empty(t, catalog.Error)
		require.Len(t, catalog.Streams, maxJSStreams)
		require.Equal(t, count > maxJSStreams, catalog.Truncated)
	}
}

func TestOccupiedCapsPerStream(t *testing.T) {
	nc := testNATSConnection(t, jsOpts(t))
	js, err := jetstream.New(nc)
	require.NoError(t, err)
	_, err = js.CreateStream(context.Background(), jetstream.StreamConfig{
		Name:     "MANY",
		Subjects: []string{"n.>"},
		Storage:  jetstream.MemoryStorage,
	})
	require.NoError(t, err)
	for i := 0; i < maxOccupiedPerStream+25; i++ {
		_, err = js.Publish(context.Background(), "n."+strconv.Itoa(i), []byte("x"))
		require.NoError(t, err)
	}

	out := occupiedSubjects(context.Background(), js, "MANY", "n.>", true)
	require.Empty(t, out.Error)
	assert.True(t, out.Truncated)
	assert.Len(t, out.Subjects, maxOccupiedPerStream)
	for i, s := range out.Subjects {
		assert.Equal(t, kindOccupied, s.Kind)
		assert.Greater(t, s.Count, uint64(0))
		if i > 0 {
			assert.Less(t, out.Subjects[i-1].Subject, s.Subject)
		}
	}
	assert.Equal(t, "n.0", out.Subjects[0].Subject)
}

func TestOccupiedDoesNotWalkEveryPage(t *testing.T) {
	nc := testNATSConnection(t, nil)
	_, err := nc.Subscribe("$JS.API.STREAM.INFO.MANY", func(m *nats.Msg) {
		var request struct {
			Offset int `json:"offset"`
		}
		_ = json.Unmarshal(m.Data, &request)
		if request.Offset != 0 {
			return
		}
		_ = m.Respond([]byte(`{"total":100001,"limit":100000,"config":{"name":"MANY","subjects":["orders.>"]},"state":{"subjects":{"orders.created":1}}}`))
	})
	require.NoError(t, err)
	require.NoError(t, nc.Flush())
	js, err := jetstream.New(nc)
	require.NoError(t, err)
	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	cat := occupiedSubjects(ctx, js, "MANY", "orders.>", true)
	require.Empty(t, cat.Error)
	require.True(t, cat.Truncated)
	require.Len(t, cat.Subjects, 1)
}

func TestOccupiedRejectsOversizePageBeforeDecode(t *testing.T) {
	nc := testNATSConnection(t, &server.Options{MaxPayload: 2 << 20})
	page := append([]byte(`{"config":{"name":"MANY"},"state":{}}`), bytes.Repeat([]byte(" "), 1<<20)...)
	_, err := nc.Subscribe("$JS.API.STREAM.INFO.MANY", func(m *nats.Msg) { _ = m.Respond(page) })
	require.NoError(t, err)
	require.NoError(t, nc.Flush())
	js, err := jetstream.New(nc)
	require.NoError(t, err)
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	result := occupiedSubjects(ctx, js, "MANY", ">", true)
	require.True(t, result.Truncated)
	require.Contains(t, result.Error, "too large")
	require.Empty(t, result.Subjects)
}

func TestOccupiedTransformedCaptureIsNotReportedEmpty(t *testing.T) {
	for _, tc := range []struct {
		name      string
		capture   string
		transform jetstream.SubjectTransformConfig
		published string
		stored    string
	}{
		{
			name: "prefix", capture: "orders.>",
			transform: jetstream.SubjectTransformConfig{Source: "orders.>", Destination: "stored.>"},
			published: "orders.created", stored: "stored.created",
		},
		{
			name: "partial", capture: "orders.>",
			transform: jetstream.SubjectTransformConfig{Source: "orders.created", Destination: "stored.created"},
			published: "orders.created", stored: "stored.created",
		},
		{
			name: "literal", capture: "orders.created",
			transform: jetstream.SubjectTransformConfig{Source: "orders.created", Destination: "stored.created"},
			published: "orders.created", stored: "stored.created",
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			nc := testNATSConnection(t, jsOpts(t))
			js, err := jetstream.New(nc)
			require.NoError(t, err)
			ctx := context.Background()
			_, err = js.CreateStream(ctx, jetstream.StreamConfig{
				Name: "TRANSFORMED", Subjects: []string{tc.capture}, Storage: jetstream.MemoryStorage,
				SubjectTransform: &tc.transform,
			})
			require.NoError(t, err)
			_, err = js.Publish(ctx, tc.published, []byte("present"))
			require.NoError(t, err)

			catalog := enumerateJetStreamPatterns(ctx, js, true)
			require.Empty(t, catalog.Error)
			require.Len(t, catalog.Streams, 1)
			require.True(t, catalog.Streams[0].Transformed)
			require.Len(t, catalog.Streams[0].Subjects, 1)
			require.Equal(t, tc.capture, catalog.Streams[0].Subjects[0].Pattern)

			occupied := occupiedSubjects(ctx, js, "TRANSFORMED", tc.capture, true)
			require.Contains(t, occupied.Error, "transforms subject names")
			require.Empty(t, occupied.Subjects)

			all := occupiedSubjects(ctx, js, "TRANSFORMED", ">", true)
			require.Empty(t, all.Error)
			require.Len(t, all.Subjects, 1)
			require.Equal(t, tc.stored, all.Subjects[0].Subject)
			require.EqualValues(t, 1, all.Subjects[0].Count)
		})
	}
}

func TestOccupiedNormalPatternsAndBuckets(t *testing.T) {
	nc := testNATSConnection(t, jsOpts(t))
	js, err := jetstream.New(nc)
	require.NoError(t, err)
	ctx := context.Background()
	_, err = js.CreateStream(ctx, jetstream.StreamConfig{
		Name: "ORDERS", Subjects: []string{"orders.>"}, Storage: jetstream.MemoryStorage,
	})
	require.NoError(t, err)
	_, err = js.Publish(ctx, "orders.created", []byte("order"))
	require.NoError(t, err)
	kv, err := js.CreateKeyValue(ctx, jetstream.KeyValueConfig{Bucket: "shop", Storage: jetstream.MemoryStorage})
	require.NoError(t, err)
	_, err = kv.Put(ctx, "item", []byte("value"))
	require.NoError(t, err)
	objects, err := js.CreateObjectStore(ctx, jetstream.ObjectStoreConfig{Bucket: "files", Storage: jetstream.MemoryStorage})
	require.NoError(t, err)
	_, err = objects.PutBytes(ctx, "note", []byte("file"))
	require.NoError(t, err)

	want := map[string]JetStreamSubject{
		"ORDERS":    {Subject: "orders.>", Pattern: "orders.>", Kind: kindPattern},
		"KV_shop":   {Subject: "$KV.shop.>", Pattern: "$KV.shop.>", Kind: kindKV},
		"OBJ_files": {Subject: "$O.files.>", Pattern: "$O.files.>", Kind: kindObject},
	}
	for _, tc := range []struct{ name, pattern, subject string }{
		{"KV_split", "$KV.split.a.>", "$KV.split.a.one"},
		{"PART_B", "$KV.split.b.>", "$KV.split.b.one"},
		{"OBJ_split", "$O.split.C.>", "$O.split.C.one"},
		{"PART_D", "$O.split.M.>", "$O.split.M.one"},
		{"KV_PREFIX", "$KV.shop", "$KV.shop"},
		{"OBJ_PREFIX", "$O.files", "$O.files"},
	} {
		_, err = js.CreateStream(ctx, jetstream.StreamConfig{
			Name: tc.name, Subjects: []string{tc.pattern}, Storage: jetstream.MemoryStorage,
		})
		require.NoError(t, err)
		_, err = js.Publish(ctx, tc.subject, []byte("value"))
		require.NoError(t, err)
		want[tc.name] = JetStreamSubject{Subject: tc.pattern, Pattern: tc.pattern, Kind: kindPattern}
	}
	catalog := enumerateJetStreamPatterns(ctx, js, true)
	require.Empty(t, catalog.Error)
	require.Len(t, catalog.Streams, len(want))
	for _, stream := range catalog.Streams {
		require.False(t, stream.Transformed)
		require.Equal(t, []JetStreamSubject{want[stream.Name]}, stream.Subjects)
		occupied := occupiedSubjects(ctx, js, stream.Name, stream.Subjects[0].Pattern, true)
		require.Empty(t, occupied.Error)
		require.Equal(t, stream.Name, occupied.Stream)
		require.NotEmpty(t, occupied.Subjects)
	}
}

func TestDiscoveryStreamMessagesLiteralSubjects(t *testing.T) {
	ns := startTestNATS(t, jsOpts(t))
	app, pool := newTestSubjectsApp(t, ns.ClientURL(), true)
	conn, err := pool.Get("id")
	require.NoError(t, err)
	defer conn.Close()
	js, err := jetstream.New(conn.Conn)
	require.NoError(t, err)
	_, err = js.CreateStream(context.Background(), jetstream.StreamConfig{Name: "ORDERS", Subjects: []string{"orders.>"}, Storage: jetstream.MemoryStorage})
	require.NoError(t, err)
	subjects := []string{"orders.a*b", "orders.a>b", "orders.a,b", "orders.a", "orders.b"}
	for _, subject := range subjects {
		_, err = js.Publish(context.Background(), subject, []byte(subject))
		require.NoError(t, err)
	}
	const path = "/api/connection/id/stream/ORDERS"
	getJSON := func(reqURL string, dst any) {
		t.Helper()
		response, err := app.Test(httptest.NewRequest(http.MethodGet, reqURL, nil))
		require.NoError(t, err)
		defer response.Body.Close()
		require.Equal(t, http.StatusOK, response.StatusCode)
		require.NoError(t, json.NewDecoder(response.Body).Decode(dst))
	}
	for _, subject := range subjects {
		query := "?subject=" + url.QueryEscape(subject)
		var info jetstream.StreamInfo
		getJSON(path+query, &info)
		require.Equal(t, map[string]uint64{subject: 1}, info.State.Subjects)
		var messages []ws.NatsMsg
		getJSON(path+"/messages"+query+"&seq_start=1", &messages)
		require.Len(t, messages, 1)
		require.Equal(t, subject, messages[0].Subject)
	}
	for _, query := range []string{"subject=orders.a&subject=orders.b", "subjects=orders.a,orders.b"} {
		var messages []ws.NatsMsg
		getJSON(path+"/messages?seq_start=1&"+query, &messages)
		require.Len(t, messages, 2)
		require.Equal(t, "orders.a", messages[0].Subject)
		require.Equal(t, "orders.b", messages[1].Subject)
	}
}

func TestDiscoveryAcquisitionDeadline(t *testing.T) {
	listener, err := net.Listen("tcp4", "127.0.0.1:0")
	require.NoError(t, err)
	defer listener.Close()
	app, _ := newTestSubjectsApp(t, listener.Addr().String(), false)
	ctx, cancel := context.WithTimeout(context.Background(), 300*time.Millisecond)
	defer cancel()
	done := make(chan error, 1)
	go func() {
		js, err := app.discoveryJetStream(ctx, "id")
		if js != nil {
			js.Conn().Close()
		}
		done <- err
	}()
	require.NoError(t, listener.(*net.TCPListener).SetDeadline(time.Now().Add(time.Second)))
	peer, err := listener.Accept()
	require.NoError(t, err)
	defer peer.Close()
	require.NoError(t, peer.SetReadDeadline(time.Now().Add(time.Second)))
	_, err = peer.Read(make([]byte, 1))
	require.ErrorIs(t, err, io.EOF)
	require.ErrorIs(t, <-done, context.DeadlineExceeded)
}

func TestDiscoveryAfterServerCancellation(t *testing.T) {
	ns := startTestNATS(t, jsOpts(t))
	app, _ := newTestSubjectsApp(t, ns.ClientURL(), false)
	ctx, cancel := context.WithCancel(context.Background())
	app.ctx = ctx
	cancel()

	for _, path := range []string{"core?filter=orders", "jetstream", "jetstream/ORDERS/occupied"} {
		resp, err := app.Test(httptest.NewRequest(http.MethodGet, "/api/connection/id/subjects/"+path, nil))
		require.NoError(t, err)
		body, err := io.ReadAll(resp.Body)
		resp.Body.Close()
		require.NoError(t, err)
		require.Contains(t, string(body), "interrupted", path)
	}
	stats, err := ns.Varz(nil)
	require.NoError(t, err)
	require.Zero(t, stats.TotalConnections)
}

func newTestSubjectsApp(t *testing.T, host string, withPool bool) (*App, connection.Pool[*connection.NatsConn]) {
	t.Helper()
	repo := connection.NewMemConnRepo()
	_, err := repo.Save(&connection.Connection{Id: "id", Hosts: []string{host}})
	require.NoError(t, err)
	var pool connection.Pool[*connection.NatsConn]
	if withPool {
		pool = connection.NewNatsConnPool(repo)
	}
	return NewServer("0", &Nui{ConnRepo: repo, ConnPool: pool}, slog.New(slog.NewTextHandler(io.Discard, nil)), false), pool
}

func testNATSConnection(t *testing.T, opts *server.Options) *nats.Conn {
	t.Helper()
	ns := startTestNATS(t, opts)
	nc, err := nats.Connect(ns.ClientURL())
	require.NoError(t, err)
	t.Cleanup(nc.Close)
	return nc
}

func startTestNATS(t *testing.T, opts *server.Options) *server.Server {
	t.Helper()
	if opts == nil {
		opts = &server.Options{}
	}
	opts.Host, opts.Port = "127.0.0.1", -1
	opts.NoLog, opts.NoSigs = true, true
	ns, err := server.NewServer(opts)
	require.NoError(t, err)
	ns.Start()
	if !ns.ReadyForConnections(5 * time.Second) {
		t.Fatal("nats server not ready")
	}
	t.Cleanup(ns.Shutdown)
	return ns
}

func jsOpts(t *testing.T) *server.Options {
	t.Helper()
	return &server.Options{JetStream: true, StoreDir: t.TempDir()}
}
