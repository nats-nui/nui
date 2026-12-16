import connection from "./connection"
import messages from "./messages"
import stream from "./stream"
import consumer from "./consumer"
import kventry from "./kventry"
import bucket from "./bucket"
import about from "./about"
import proto from "./proto"
import object from "./object"
import objectStore from "./objectStore"


export const handlers = [
	...connection,
	...messages,
	...stream,
	...consumer,
	...kventry,
	...bucket,
	...about,
	...proto,
	...object,
	...objectStore,
]
