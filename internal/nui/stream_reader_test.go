package nui

import (
	"context"
	"testing"
	"time"

	"github.com/nats-io/nats-server/v2/server"
	"github.com/nats-io/nats.go"
	"github.com/nats-io/nats.go/jetstream"
	"github.com/stretchr/testify/require"
)

const testStream = "S"

// fakeStream only answers the one-message reads, so that the tests control how
// the batch requests are answered.
type fakeStream struct {
	jetstream.Stream
	reads int
}

func (f *fakeStream) CachedInfo() *jetstream.StreamInfo {
	return &jetstream.StreamInfo{Config: jetstream.StreamConfig{Name: testStream, AllowDirect: true}}
}

func (f *fakeStream) GetMsg(_ context.Context, seq uint64, _ ...jetstream.GetMsgOpt) (*jetstream.RawStreamMsg, error) {
	f.reads++
	return &jetstream.RawStreamMsg{Sequence: seq}, nil
}

func newTestReader(t *testing.T, respond nats.MsgHandler) (*streamReader, *fakeStream) {
	srv, err := server.NewServer(&server.Options{Host: "127.0.0.1", Port: -1, NoLog: true, NoSigs: true})
	require.NoError(t, err)
	srv.Start()
	t.Cleanup(srv.Shutdown)
	require.True(t, srv.ReadyForConnections(5*time.Second))
	nc, err := nats.Connect(srv.ClientURL())
	require.NoError(t, err)
	t.Cleanup(nc.Close)
	if respond != nil {
		_, err = nc.Subscribe("$JS.API.DIRECT.GET."+testStream, respond)
		require.NoError(t, err)
	}
	js, err := jetstream.New(nc)
	require.NoError(t, err)
	stream := &fakeStream{}
	return newStreamReader(js, stream), stream
}

func TestStreamReaderTimeoutIsNotAnEmptyStream(t *testing.T) {
	reader, stream := newTestReader(t, func(*nats.Msg) {})
	ctx, cancel := context.WithTimeout(context.Background(), 200*time.Millisecond)
	defer cancel()

	_, _, err := reader.next(ctx, 1, ">", 10)

	require.ErrorIs(t, err, nats.ErrTimeout)
	require.Zero(t, stream.reads)
}

func TestStreamReaderFallsBackWhenBatchIsUnsupported(t *testing.T) {
	batchRequests := make(chan struct{}, 10)
	// servers older than 2.11 answer with a single message without the pending count
	oldServer := func(msg *nats.Msg) {
		batchRequests <- struct{}{}
		resp := nats.NewMsg(msg.Reply)
		resp.Header.Set(jetstream.StreamHeader, testStream)
		resp.Header.Set(jetstream.SequenceHeader, "7")
		_ = msg.RespondMsg(resp)
	}
	for name, respond := range map[string]nats.MsgHandler{"old server": oldServer, "no responders": nil} {
		t.Run(name, func(t *testing.T) {
			reader, stream := newTestReader(t, respond)

			for range 2 {
				msgs, more, err := reader.next(context.Background(), 7, ">", 10)
				require.NoError(t, err)
				require.True(t, more)
				require.Len(t, msgs, 1)
				require.Equal(t, uint64(7), msgs[0].Sequence)
			}
			require.Equal(t, 2, stream.reads)
		})
	}
	require.Len(t, batchRequests, 1, "batch must not be tried again once unsupported")
}
