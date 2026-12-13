/** Plain-text projection of a markdown body, used for list previews. */
export function stripMarkdown(text: string): string {
	return text
		.replace(/```[\s\S]*?```/g, ' ')
		.replace(/^(?=.*\|)\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/gm, ' ')
		.replace(/(\\?)\|/g, (_match: string, escaped: string) => (escaped ? '|' : ' '))
		.replace(/`([^`]*)`/g, '$1')
		.replace(/^---$/gm, ' ')
		.replace(/^#{1,6}\s+/gm, '')
		.replace(/^>\s?/gm, '')
		.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
		.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
		.replace(/(\*\*|__)(.*?)\1/g, '$2')
		.replace(/(\*|_)(.*?)\1/g, '$2')
		.replace(/~~(.*?)~~/g, '$1')
		.replace(/\s+/g, ' ')
		.trim();
}
