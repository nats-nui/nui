package nui

import (
	"context"
	"errors"
	"fmt"
	"strconv"
	"sync"
	"sync/atomic"
	"time"

	"github.com/nats-io/nats.go"
	"github.com/nats-io/nats.go/jetstream"
	"github.com/synadia-io/orbit.go/jetstreamext"
)

const (
	batchMaxMsgs  = 500
	batchMaxBytes = 8 * 1024 * 1024
	batchTimeout  = 10 * time.Second
	// maxParallelReads bounds the concurrent requests of one listing.
	maxParallelReads = 16

	numPendingHeader   = "Nats-Num-Pending"
	lastSequenceHeader = "Nats-Last-Sequence"
)

// streamReader reads messages directly from a stream, without creating
// consumers, so it works on any stream regardless of its retention policy.
// Messages are read in batches when the stream and the server allow it, and one
// per request otherwise.
type streamReader struct {
	js      jetstream.JetStream
	stream  jetstream.Stream
	noBatch atomic.Bool
}

func newStreamReader(js jetstream.JetStream, stream jetstream.Stream) *streamReader {
	r := &streamReader{js: js, stream: stream}
	r.noBatch.Store(!stream.CachedInfo().Config.AllowDirect)
	return r
}

// next returns up to count messages matching subject (which may be a wildcard),
// in ascending order, with a sequence >= fromSeq. It may return fewer than
// count: more tells whether other matching messages can follow.
func (r *streamReader) next(ctx context.Context, fromSeq uint64, subject string, count int) (msgs []*jetstream.RawStreamMsg, more bool, err error) {
	fromSeq = max(fromSeq, 1)
	if count > 1 && !r.noBatch.Load() {
		msgs, pending, err := r.batch(ctx, count, jetstreamext.GetBatchSeq(fromSeq), jetstreamext.GetBatchSubject(subject))
		if !isBatchUnsupported(err) {
			return msgs, pending > 0, err
		}
		r.noBatch.Store(true)
	}
	msg, err := r.stream.GetMsg(ctx, fromSeq, jetstream.WithGetMsgSubject(subject))
	if errors.Is(err, jetstream.ErrMsgNotFound) {
		return nil, false, nil
	}
	if err != nil {
		return nil, false, err
	}
	return []*jetstream.RawStreamMsg{msg}, true, nil
}

// batch returns up to count messages, and how many matching ones follow them.
func (r *streamReader) batch(ctx context.Context, count int, opts ...jetstreamext.GetBatchOpt) (msgs []*jetstream.RawStreamMsg, pending uint64, err error) {
	ctx, cancel := context.WithTimeout(ctx, batchTimeout)
	defer cancel()
	count = min(count, batchMaxMsgs)
	opts = append(opts, jetstreamext.GetBatchMaxBytes(batchMaxBytes))
	it, err := jetstreamext.GetBatch(ctx, r.js, r.stream.CachedInfo().Config.Name, count, opts...)
	if err != nil {
		return nil, 0, err
	}
	msgs = make([]*jetstream.RawStreamMsg, 0, count)
	for msg, err := range it {
		if errors.Is(err, jetstreamext.ErrNoMessages) {
			return nil, 0, nil
		}
		if err != nil {
			return nil, 0, err
		}
		pending, err = strconv.ParseUint(msg.Header.Get(numPendingHeader), 10, 64)
		if err != nil {
			return nil, 0, fmt.Errorf("invalid %s header: %w", numPendingHeader, err)
		}
		// they describe the batch, not the message
		msg.Header.Del(numPendingHeader)
		msg.Header.Del(lastSequenceHeader)
		msgs = append(msgs, msg)
		if len(msgs) == count || pending == 0 {
			break
		}
	}
	// On timeout the iterator just ends. "No messages" is always explicit, so
	// don't let a slow server look like an empty stream.
	if len(msgs) == 0 {
		return nil, 0, fmt.Errorf("reading messages from stream: %w", nats.ErrTimeout)
	}
	return msgs, pending, nil
}

// countFrom returns, for each of seqs, how many messages with a sequence >= to
// it match one of subjects. A message matching several subjects is counted for
// each of them. It needs batch support.
func (r *streamReader) countFrom(ctx context.Context, seqs []uint64, subjects []string) ([]uint64, error) {
	partial := make([]uint64, len(seqs)*len(subjects))
	err := inParallel(len(partial), func(i int) error {
		seq, subject := seqs[i/len(subjects)], subjects[i%len(subjects)]
		msgs, pending, err := r.batch(ctx, 1, jetstreamext.GetBatchSeq(seq), jetstreamext.GetBatchSubject(subject))
		partial[i] = uint64(len(msgs)) + pending
		return err
	})
	counts := make([]uint64, len(seqs))
	for i, n := range partial {
		counts[i/len(subjects)] += n
	}
	return counts, err
}

// firstSeqSince returns the sequence of the first message stored at or after t.
// found is false when every message predates t.
func (r *streamReader) firstSeqSince(ctx context.Context, info *jetstream.StreamInfo, t time.Time) (seq uint64, found bool, err error) {
	if !r.noBatch.Load() {
		msgs, _, err := r.batch(ctx, 1, jetstreamext.GetBatchStartTime(t), jetstreamext.GetBatchSubject(">"))
		if !isBatchUnsupported(err) {
			if err != nil || len(msgs) == 0 {
				return 0, false, err
			}
			return msgs[0].Sequence, true, nil
		}
		r.noBatch.Store(true)
	}
	return findSeqByTime(ctx, r, info, t)
}

// lastSeq returns the sequence of the last message of the stream matching one of
// subjects, or 0 when there is none.
func (r *streamReader) lastSeq(ctx context.Context, subjects []string) (uint64, error) {
	seqs := make([]uint64, len(subjects))
	err := inParallel(len(subjects), func(i int) error {
		msg, err := r.stream.GetLastMsgForSubject(ctx, subjects[i])
		if errors.Is(err, jetstream.ErrMsgNotFound) {
			return nil
		}
		if err != nil {
			return err
		}
		seqs[i] = msg.Sequence
		return nil
	})
	last := uint64(0)
	for _, seq := range seqs {
		last = max(last, seq)
	}
	return last, err
}

func isBatchUnsupported(err error) bool {
	return errors.Is(err, jetstreamext.ErrBatchUnsupported) || errors.Is(err, nats.ErrNoResponders)
}

// inParallel calls fn for every index in [0, n) and waits for all of them.
func inParallel(n int, fn func(i int) error) error {
	errs := make([]error, n)
	slots := make(chan struct{}, maxParallelReads)
	var wg sync.WaitGroup
	for i := range n {
		slots <- struct{}{}
		wg.Go(func() {
			defer func() { <-slots }()
			errs[i] = fn(i)
		})
	}
	wg.Wait()
	return errors.Join(errs...)
}
