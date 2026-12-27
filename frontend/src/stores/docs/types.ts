
export enum DOC_TYPE {
	EMPTY = "empty",
	CONNECTIONS = "connectons",
	CONNECTION = "connecton",
	CNN_METRICS = "cnn_metrics",
	CLIENT_METRICS = "client_metrics",
	CNN_LOADER = "cnn_loader",

	MESSAGES = "messages",
	MESSAGE = "message",
	MESSAGE_SEND = "message_send",
	SUBJECTS = "subjects",

	STREAMS = "streams",
	STREAM = "stream",
	STREAM_MESSAGES = "stream_messages",

	CONSUMERS = "consumers",
	CONSUMER = "consumer",

	BUCKETS = "buckets",
	BUCKET = "bucket",
	KVENTRIES = "kventries",
	KVENTRY = "kventry",

	OBJECT_STORES = "object_stores",
	OBJECT_STORE = "object_store",
	OBJECTS = "objects",
	OBJECT = "object",

	LOGS = "logs",
	ABOUT = "about",

	HELP = "help",
	SYNC = "sync",
	JSON_CONFIG = "json_config",
	SHORTCUT = "shortcut",
}

export enum EDIT_STATE {
	NEW,
	READ,
	EDIT,
}

export const ANIM_TIME_CSS = 200
