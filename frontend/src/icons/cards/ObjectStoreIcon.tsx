const ObjectStoreIcon = (props) => (
	<svg
		xmlns="http://www.w3.org/2000/svg"
		width="24" height="24"
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		{...props}
	>
		<path d="M3.5 8L12 3L20.5 8L12 13L3.5 8Z" fill="currentColor" strokeLinejoin="round" />
		<path d="M3.5 8V17L12 21.5V13L3.5 8Z" strokeWidth="1.4" strokeLinejoin="round" />
		<path d="M20.5 8V17L12 21.5V13L20.5 8Z" strokeWidth="1.4" strokeLinejoin="round" />
		<path d="M7.5 10.2V15M12 13V18.5M16.5 10.2V15" strokeWidth="1.2" strokeLinecap="round" />
	</svg>
)

export default ObjectStoreIcon
