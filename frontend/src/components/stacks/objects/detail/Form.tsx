import { ObjectStore } from "@/stores/stacks/objects/detail"
import { formatNumber } from "@/utils/string"
import { dateShow } from "@/utils/time"
import { TitleAccordion } from "@priolo/jack"
import { useStore } from "@priolo/jon"
import { FunctionComponent } from "react"



interface Props {
	store?: ObjectStore
}

interface ReadOnlyRowProps {
	label: string
	value?: React.ReactNode
}

const ReadOnlyRow: FunctionComponent<ReadOnlyRowProps> = ({
	label,
	value,
}) => <div className="lyt-v">
	<div className="jack-lbl-prop">{label}</div>
	<div className="jack-lbl-readonly" style={{ overflowWrap: "anywhere" }}>
		{value ?? "--"}
	</div>
</div>

const Form: FunctionComponent<Props> = ({
	store,
}) => {

	const state = useStore(store)
	const object = state.object
	if (!object) return null

	const headers = Object.entries(object.headers ?? {})
	const metadata = Object.entries(object.metadata ?? {})

	return <div className="jack-lyt-form">
		<TitleAccordion title="BASE">
			<ReadOnlyRow label="NAME" value={object.name} />
			<ReadOnlyRow label="BUCKET" value={object.bucket} />
			<ReadOnlyRow label="DESCRIPTION" value={object.description} />
		</TitleAccordion>

		<TitleAccordion title="STORAGE">
			<div className="lyt-h-props">
				<div className="item">
					<ReadOnlyRow label="SIZE" value={formatNumber(object.size)} />
				</div>
				<div className="lbl-divider-v" />
				<div className="item">
					<ReadOnlyRow label="CHUNKS" value={formatNumber(object.chunks)} />
				</div>
			</div>
			<ReadOnlyRow label="MODIFIED" value={dateShow(object.mtime)} />
			<ReadOnlyRow label="NUID" value={object.nuid} />
			<ReadOnlyRow label="DIGEST" value={object.digest} />
		</TitleAccordion>

		{!!object.opts && <TitleAccordion title="OPTIONS" open={false}>
			<ReadOnlyRow label="CHUNK SIZE" value={object.opts.chunkSize ? formatNumber(object.opts.chunkSize) : null} />
			{!!object.opts.link && <>
				<ReadOnlyRow label="LINK BUCKET" value={object.opts.link.bucket} />
				<ReadOnlyRow label="LINK OBJECT" value={object.opts.link.name} />
			</>}
		</TitleAccordion>}

		{!!headers.length && <TitleAccordion title="HEADERS" open={false}>
			{headers.map(([key, values]) =>
				<ReadOnlyRow
					key={key}
					label={key}
					value={values.join(", ")}
				/>
			)}
		</TitleAccordion>}

		{!!metadata.length && <TitleAccordion title="METADATA" open={false}>
			{metadata.map(([key, value]) =>
				<ReadOnlyRow
					key={key}
					label={key}
					value={value}
				/>
			)}
		</TitleAccordion>}
	</div>
}

export default Form
