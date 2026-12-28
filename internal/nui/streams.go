package nui

import (
	"context"
	"errors"
	"github.com/gofiber/fiber/v2"
	"github.com/nats-io/nats.go/jetstream"
	"github.com/nats-nui/nui/internal/ws"
	"strconv"
	"strings"
	"time"
)

func (a *App) HandleIndexStreams(c *fiber.Ctx) error {
	js, ok, err := a.jsOrFail(c)
	if !ok {
		return err
	}
	listener := js.ListStreams(c.Context())
	infos := make([]*jetstream.StreamInfo, 0)
	for {
		select {
		case info, ok := <-listener.Info():
			err := listener.Err()
			if err != nil {
				if !errors.Is(err, jetstream.ErrEndOfData) {
					return a.logAndFiberError(c, err, 500)
				}
				return c.JSON(infos)
			}
			if !ok {
				return c.JSON(infos)
			}
			infos = append(infos, info)
		}
	}
}

func (a *App) HandleShowStream(c *fiber.Ctx) error {
	streamName := c.Params("stream_name")
	if streamName == "" {
		return c.Status(422).JSON("stream_name is required")
	}
	js, ok, err := a.jsOrFail(c)
	if !ok {
		return err
	}
	stream, err := js.Stream(c.Context(), streamName)
	if err != nil {
		return a.logAndFiberError(c, err, 422)
	}
	info, err := stream.Info(c.Context(), jetstream.WithSubjectFilter(">"))
	if err != nil {
		return a.logAndFiberError(c, err, 500)
	}
	return c.JSON(info)
}

func (a *App) HandleCreateStream(c *fiber.Ctx) error {
	js, ok, err := a.jsOrFail(c)
	if !ok {
		return err
	}
	cfg := jetstream.StreamConfig{}
	err = c.BodyParser(&cfg)
	if err != nil {
		return a.logAndFiberError(c, err, 422)
	}
	stream, err := js.CreateStream(c.Context(), cfg)
	if err != nil {
		return a.logAndFiberError(c, err, 422)
	}
	info, err := stream.Info(c.Context())
	if err != nil {
		return a.logAndFiberError(c, err, 500)
	}
	return c.JSON(info)
}

func (a *App) HandleUpdateStream(c *fiber.Ctx) error {
	js, ok, err := a.jsOrFail(c)
	if !ok {
		return err
	}
	cfg := jetstream.StreamConfig{}
	err = c.BodyParser(&cfg)
	if err != nil {
		return a.logAndFiberError(c, err, 422)
	}
	stream, err := js.UpdateStream(c.Context(), cfg)
	if err != nil {
		return a.logAndFiberError(c, err, 422)
	}
	info, err := stream.Info(c.Context())
	if err != nil {
		return a.logAndFiberError(c, err, 500)
	}
	return c.JSON(info)
}

func (a *App) HandleDeleteStream(c *fiber.Ctx) error {
	js, ok, err := a.jsOrFail(c)
	if !ok {
		return err
	}
	streamName := c.Params("stream_name")
	if streamName == "" {
		return c.Status(422).JSON("stream_name is required")
	}
	_, err = js.Stream(c.Context(), streamName)
	if err != nil {
		return a.logAndFiberError(c, err, 422)
	}
	err = js.DeleteStream(c.Context(), streamName)
	if err != nil {
		return a.logAndFiberError(c, err, 500)
	}
	return c.SendStatus(200)
}

func (a *App) HandlePurgeStream(c *fiber.Ctx) error {
	js, ok, err := a.jsOrFail(c)
	if !ok {
		return err
	}
	streamName := c.Params("stream_name")
	if streamName == "" {
		return c.Status(422).JSON("stream_name is required")
	}
	stream, err := js.Stream(c.Context(), streamName)
	if err != nil {
		return a.logAndFiberError(c, err, 422)
	}
	var options []jetstream.StreamPurgeOpt
	reqOptions := &map[string]any{}

	err = c.BodyParser(&reqOptions)
	if err != nil {
		return a.logAndFiberError(c, err, 422)
	}

	if reqOptions != nil {
		for key, value := range *reqOptions {
			switch key {
			case "seq":
				if val, ok := value.(float64); ok && val >= 1 {
					options = append(options, jetstream.WithPurgeSequence(uint64(val)))
				}
			case "keep":
				if val, ok := value.(float64); ok && val >= 1 {
					options = append(options, jetstream.WithPurgeKeep(uint64(val)))
				}
			case "subject":
				if val, ok := value.(string); ok && val != "" {
					options = append(options, jetstream.WithPurgeSubject(val))
				}
			}
		}
	}
	err = stream.Purge(c.Context(), options...)
	if err != nil {
		return a.logAndFiberError(c, err, 500)
	}
	return c.SendStatus(204)
}

func (a *App) HandleSealStream(c *fiber.Ctx) error {
	//conn, err := a.nui.ConnPool.Get(c.Params("connection_id"))
	//if err != nil {
	//	return a.logAndFiberError(c,err,404)
	//}
	//js, err := jetstream.New(conn.Conn)
	//if err != nil {
	//	return a.logAndFiberError(c,err,422)
	//}
	//streamName := c.Params("stream_name")
	//if streamName == "" {
	//	return c.Status(422).JSON("stream_name is required")
	//}
	//stream, err := js.Stream(c.Context(), streamName)
	//if err != nil {
	//	return a.logAndFiberError(c,err,422)
	//}
	//
	//if err != nil {
	//	return a.logAndFiberError(c,err,500)
	//}
	return c.SendStatus(200)
}

func (a *App) HandleIndexStreamMessages(c *fiber.Ctx) error {
	js, ok, err := a.jsOrFail(c)
	if !ok {
		return err
	}
	streamName := c.Params("stream_name")
	if streamName == "" {
		return c.Status(422).JSON("stream_name is required")
	}
	stream, err := js.Stream(c.Context(), streamName)
	if err != nil {
		return a.logAndFiberError(c, err, 422)
	}

	// just fetched together with the stream
	info := stream.CachedInfo()

	// If there are no messages in the stream, return an empty array without further processing
	if info.State.Msgs == 0 {
		return c.JSON([]ws.NatsMsg{})
	}

	// Subjects to filter on. An empty filter matches every subject (">").
	subjects := strings.Split(c.Query("subjects"), ",")
	if len(subjects) == 0 || subjects[0] == "" {
		subjects = []string{">"}
	}

	// interval is the number of messages to return. A negative value walks
	// backwards, returning the |interval| messages ending at the start position.
	interval, err := strconv.Atoi(c.Query("interval"))
	if err != nil {
		interval = 25
	}
	limit := interval
	if limit < 0 {
		limit = -limit
	}
	if limit == 0 {
		return c.JSON([]ws.NatsMsg{})
	}

	// Messages are read directly from the stream, so no consumer is created.
	// This is what allows browsing WorkQueue and Interest streams, where extra or
	// overlapping consumers are forbidden by the server.
	reader := newStreamReader(js, stream)
	var raw []*jetstream.RawStreamMsg
	if timeStr := c.Query("start_time"); timeStr != "" {
		t, err := time.Parse(time.RFC3339, timeStr)
		if err != nil {
			return a.logAndFiberError(c, err, 422)
		}
		startSeq, found, err := reader.firstSeqSince(c.Context(), info, t)
		if err != nil {
			return a.logAndFiberError(c, err, 500)
		}
		if !found {
			return c.JSON([]ws.NatsMsg{})
		}
		raw, err = collectForward(c.Context(), reader, startSeq, subjects, 0, limit)
		if err != nil {
			return a.logAndFiberError(c, err, 500)
		}
		return c.JSON(toNatsMsgs(raw))
	}

	querySeq, err := strconv.Atoi(c.Query("seq_start"))
	if err != nil {
		if interval > 0 {
			querySeq = int(info.State.FirstSeq)
		} else {
			querySeq = int(info.State.LastSeq)
		}
	}
	querySeq = max(querySeq, 1)

	if interval > 0 {
		raw, err = collectForward(c.Context(), reader, uint64(querySeq), subjects, 0, limit)
	} else {
		raw, err = collectBackward(c.Context(), reader, info, uint64(querySeq), subjects, limit)
	}
	if err != nil {
		return a.logAndFiberError(c, err, 500)
	}
	return c.JSON(toNatsMsgs(raw))
}

// subjectFeed holds the messages of one subject read ahead by collectForward.
type subjectFeed struct {
	subject string
	queue   []*jetstream.RawStreamMsg
	nextSeq uint64
	done    bool
}

func (f *subjectFeed) refill(ctx context.Context, reader *streamReader, maxSeq uint64, count int) error {
	if maxSeq > 0 {
		if f.nextSeq > maxSeq {
			f.done = true
			return nil
		}
		count = int(min(uint64(count), maxSeq-f.nextSeq+1))
	}
	msgs, more, err := reader.next(ctx, f.nextSeq, f.subject, count)
	if err != nil {
		return err
	}
	f.done = !more
	for _, msg := range msgs {
		if maxSeq > 0 && msg.Sequence > maxSeq {
			f.done = true
			break
		}
		f.queue = append(f.queue, msg)
		f.nextSeq = msg.Sequence + 1
	}
	return nil
}

// collectForward returns at most limit messages matching one of subjects, in
// ascending sequence order, starting at startSeq. When maxSeq > 0, messages
// beyond maxSeq are excluded. Gaps left by deleted or expired messages are
// skipped naturally, since reads jump to the next existing message.
func collectForward(ctx context.Context, reader *streamReader, startSeq uint64, subjects []string, maxSeq uint64, limit int) ([]*jetstream.RawStreamMsg, error) {
	// limit comes from the request, so don't trust it for a large allocation
	msgs := make([]*jetstream.RawStreamMsg, 0, min(limit, 256))
	feeds := make([]*subjectFeed, 0, len(subjects))
	for _, subject := range subjects {
		feeds = append(feeds, &subjectFeed{subject: subject, nextSeq: max(startSeq, 1)})
	}
	for len(msgs) < limit {
		var empty []*subjectFeed
		for _, feed := range feeds {
			if len(feed.queue) == 0 && !feed.done {
				empty = append(empty, feed)
			}
		}
		err := inParallel(len(empty), func(i int) error {
			return empty[i].refill(ctx, reader, maxSeq, limit-len(msgs))
		})
		if err != nil {
			return nil, err
		}
		var best *jetstream.RawStreamMsg
		for _, feed := range feeds {
			if len(feed.queue) > 0 && (best == nil || feed.queue[0].Sequence < best.Sequence) {
				best = feed.queue[0]
			}
		}
		if best == nil {
			break
		}
		msgs = append(msgs, best)
		// overlapping subjects can hold the same message
		for _, feed := range feeds {
			if len(feed.queue) > 0 && feed.queue[0].Sequence == best.Sequence {
				feed.queue = feed.queue[1:]
			}
		}
	}
	return msgs, nil
}

// collectBackward returns up to limit messages matching one of subjects whose
// sequence is <= startSeq, in ascending order (the tail of the match set). It
// scans adjacent windows from startSeq towards the beginning of the stream, so
// it needs no consumer while still honouring gaps and subject filters. The first
// window is as long as the page. If it isn't enough, the next one is located by
// counting the matches when the server can do it, and by growing it otherwise.
func collectBackward(ctx context.Context, reader *streamReader, info *jetstream.StreamInfo, startSeq uint64, subjects []string, limit int) ([]*jetstream.RawStreamMsg, error) {
	firstSeq := max(info.State.FirstSeq, 1)
	upper := min(startSeq, info.State.LastSeq)
	// A window grown over a long stretch without matches can end up on a dense
	// one, so cap how much of it is read.
	maxRead := 4 * limit
	window := uint64(limit)
	msgs := []*jetstream.RawStreamMsg{}
	for first := true; upper >= firstSeq && len(msgs) < limit; first = false {
		if !first && !reader.noBatch.Load() {
			lo, matches, err := findWindowStart(ctx, reader, firstSeq, upper, subjects, uint64(limit-len(msgs)))
			if err != nil {
				return nil, err
			}
			page, err := collectForward(ctx, reader, lo, subjects, upper, int(matches))
			if err != nil {
				return nil, err
			}
			msgs = append(page, msgs...)
			upper = lo - 1
			continue
		}
		lo := firstSeq
		if upper-firstSeq >= window {
			lo = upper - window + 1
		}
		page, err := collectForward(ctx, reader, lo, subjects, upper, maxRead)
		if err != nil {
			return nil, err
		}
		if len(page) == maxRead && page[maxRead-1].Sequence < upper {
			// Too dense: only the end of this window is needed, so restart from
			// its last match with a small window.
			upper, err = findLastSeq(ctx, reader, page[maxRead-1].Sequence, upper, subjects)
			if err != nil {
				return nil, err
			}
			window = uint64(limit)
			continue
		}
		msgs = append(page, msgs...)
		upper = lo - 1
		window *= 4
		// The matches can all be far from the end of the stream: go straight to
		// the last one instead of growing the window up to it.
		if first && len(msgs) == 0 && reader.noBatch.Load() {
			last, err := reader.lastSeq(ctx, subjects)
			if err != nil {
				return nil, err
			}
			if last < upper {
				upper = last
				window = uint64(limit)
			}
		}
	}
	if len(msgs) > limit {
		msgs = msgs[len(msgs)-limit:]
	}
	return msgs, nil
}

// windowProbes is how many positions are tried at once to locate a window.
const windowProbes = 8

// findWindowStart returns a sequence such that [start, upper] holds at least
// need matches and not many more, or firstSeq when there are fewer. It counts
// the matches from several positions at once, because the time to locate the
// window is all in the round trips.
func findWindowStart(ctx context.Context, reader *streamReader, firstSeq, upper uint64, subjects []string, need uint64) (start, matches uint64, err error) {
	// probes go from upper to firstSeq, at increasing distances
	var probes []uint64
	for distance := need; distance <= upper-firstSeq; distance *= 4 {
		probes = append(probes, upper-distance+1)
	}
	probes = append(probes, firstSeq)

	// the window starts in [tooMany, tooFew)
	tooMany, tooFew := firstSeq, upper+1
	tooManyMatches := uint64(0)
	for {
		// The matches after upper are not part of the window. Count them each
		// time, since messages can arrive in the meantime.
		counts, err := reader.countFrom(ctx, append([]uint64{upper + 1}, probes...), subjects)
		if err != nil {
			return 0, 0, err
		}
		for i, probe := range probes {
			matches = counts[i+1] - min(counts[0], counts[i+1])
			if probe == firstSeq || matches >= need {
				tooMany, tooManyMatches = probe, matches
				break
			}
			tooFew = probe
		}
		if tooManyMatches <= 2*need || tooFew <= tooMany+1 {
			return tooMany, tooManyMatches, nil
		}
		// narrow it down with evenly spaced positions
		probes = probes[:0]
		step := max((tooFew-tooMany)/(windowProbes+1), 1)
		for probe := tooFew - step; probe > tooMany && len(probes) < windowProbes; probe -= min(step, probe) {
			probes = append(probes, probe)
		}
	}
}

// findLastSeq returns the sequence of the last message matching one of subjects
// in [matchSeq, upper], using a binary search. matchSeq must be the sequence of
// a matching message.
func findLastSeq(ctx context.Context, reader *streamReader, matchSeq, upper uint64, subjects []string) (uint64, error) {
	for matchSeq < upper {
		mid := matchSeq + (upper-matchSeq+1)/2
		next, err := collectForward(ctx, reader, mid, subjects, upper, 1)
		if err != nil {
			return 0, err
		}
		if len(next) == 0 {
			upper = mid - 1
			continue
		}
		matchSeq = next[0].Sequence
	}
	return matchSeq, nil
}

// findSeqByTime returns the sequence of the first message whose timestamp is at
// or after t, using a binary search over the stream sequences (message
// timestamps are monotonic with sequence). found is false when every message
// predates t. It reads messages directly and creates no consumer.
func findSeqByTime(ctx context.Context, reader *streamReader, info *jetstream.StreamInfo, t time.Time) (uint64, bool, error) {
	lo, hi := info.State.FirstSeq, info.State.LastSeq
	if hi < lo {
		return 0, false, nil
	}
	var result uint64
	for lo <= hi {
		mid := lo + (hi-lo)/2
		msgs, _, err := reader.next(ctx, mid, ">", 1)
		if err != nil {
			return 0, false, err
		}
		if len(msgs) == 0 {
			// No message exists at or after mid, so any match is lower.
			if mid == 0 {
				break
			}
			hi = mid - 1
			continue
		}
		msg := msgs[0]
		if msg.Time.Before(t) {
			lo = msg.Sequence + 1
			continue
		}
		// This message is a match; look for an earlier one below mid.
		result = msg.Sequence
		if mid == 0 {
			break
		}
		hi = mid - 1
	}
	if result == 0 {
		return 0, false, nil
	}
	return result, true, nil
}

func toNatsMsgs(raw []*jetstream.RawStreamMsg) []ws.NatsMsg {
	msgs := make([]ws.NatsMsg, 0, len(raw))
	for _, m := range raw {
		msgs = append(msgs, ws.NatsMsg{
			Subject:    m.Subject,
			SeqNum:     m.Sequence,
			ReceivedAt: m.Time,
			Payload:    m.Data,
			Headers:    m.Header,
		})
	}
	return msgs
}

func (a *App) HandleDeleteStreamMessage(c *fiber.Ctx) error {
	js, ok, err := a.jsOrFail(c)
	if !ok {
		return err
	}
	streamName := c.Params("stream_name")
	if streamName == "" {
		return c.Status(422).JSON("stream_name is required")
	}
	stream, err := js.Stream(c.Context(), streamName)
	if err != nil {
		return a.logAndFiberError(c, err, 500)
	}
	seq, err := strconv.Atoi(c.Params("seq"))
	if err != nil {
		return a.logAndFiberError(c, err, 422)
	}
	if seq <= 0 {
		return c.Status(422).JSON("seq must be greater than 0")
	}
	err = stream.DeleteMsg(c.Context(), uint64(seq))
	if err != nil {
		if errors.Is(err, jetstream.ErrMsgNotFound) {
			return c.Status(404).JSON("message not found")
		}
		return a.logAndFiberError(c, err, 500)
	}
	return c.SendStatus(200)
}
