import DownloadIcon from "@/icons/DownloadIcon"
import { ObjectStore } from "@/stores/stacks/objects/detail"
import { Button, OptionsCmp } from "@priolo/jack"
import { FunctionComponent } from "react"



interface Props {
	store?: ObjectStore
}

const Actions: FunctionComponent<Props> = ({
	store,
}) => {

	const handleDownload = () => store.download()
	const handleDelete = () => store.delete()

	if (!store.state.object) return null

	return <>
		<OptionsCmp
			style={{ marginLeft: 5 }}
			store={store}
		/>
		<div style={{ flex: 1 }} />
		<Button onClick={handleDownload}>
			<DownloadIcon style={{ width: 13, height: 13, marginRight: 4 }} />
			DOWNLOAD
		</Button>
		<Button onClick={handleDelete}>
			DELETE
		</Button>
	</>
}

export default Actions
