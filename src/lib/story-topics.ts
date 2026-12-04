export const topicVersion = 2;
export const taxonomy: Record<string, { d: string; sub: Record<string, string> }> = {
	dev: {
		d: 'software development and programming',
		sub: {
			rust: 'the Rust programming language',
			go: 'the Go programming language',
			python: 'the Python programming language',
			jsts: 'JavaScript or TypeScript',
			cpp: 'C or C++',
			functional: 'functional programming languages like Haskell, OCaml, Elixir or Lisp',
			compilers: 'compilers, interpreters or programming language design',
			verification:
				'formal verification, proof assistants, model checking or machine-checked proofs',
			web: 'web frontend development, CSS or browsers',
			mobile: 'iOS or Android app development',
			devtools: 'editors, IDEs, terminals or other developer tools',
			oss: 'open source projects, licensing or maintainers',
			practices: 'testing, code review, architecture or engineering practices'
		}
	},
	ai: {
		d: 'artificial intelligence and machine learning',
		sub: {
			llm: 'large language models and chatbots',
			agents: 'AI agents that take actions autonomously',
			coding: 'AI tools for writing code',
			research: 'machine learning research papers or new model architectures',
			local: 'running AI models locally on your own hardware',
			inference:
				'running or serving trained AI models, especially inference speed, memory or efficiency',
			media: 'AI generation of images, video, music or voice',
			safety: 'AI safety, alignment or risks',
			industry: 'AI companies, funding or business deals'
		}
	},
	infra: {
		d: 'infrastructure, operations and backend systems',
		sub: {
			db: 'databases like Postgres, SQLite or data storage engines',
			cloud: 'cloud platforms like AWS, GCP or Cloudflare',
			datacenters:
				'physical data centers, including their construction, cooling, power or permitting',
			selfhost: 'self-hosting services on your own servers',
			devops: 'CI/CD, containers, Kubernetes or deployment',
			networking: 'networking, DNS, protocols or the internet backbone',
			os: 'Linux, BSD or operating system internals',
			perf: 'performance optimisation or scaling systems',
			outages: 'service outages and incident postmortems'
		}
	},
	data: {
		d: 'data analysis, visualisation and data engineering',
		sub: {
			viz: 'data visualisation or charts',
			eng: 'data pipelines or data engineering',
			stats: 'statistics or data analysis methods',
			datasets: 'interesting public datasets'
		}
	},
	security: {
		d: 'computer security and privacy',
		sub: {
			vuln: 'software vulnerabilities or exploits',
			breaches: 'data breaches or hacking incidents',
			privacy: 'personal privacy and tracking',
			cryptography: 'cryptography or encryption',
			surveillance: 'government surveillance'
		}
	},
	hardware: {
		d: 'computer hardware and electronics, including software when specialized hardware or GPU acceleration is central to the headline',
		sub: {
			chips: 'CPUs, GPUs or semiconductor manufacturing',
			gpu: 'graphics processors, GPU memory, graphics cards or software whose GPU acceleration is central to the headline. A company name or incidental GPU mention is insufficient',
			diy: 'DIY electronics, microcontrollers or maker projects',
			retro: 'retro or vintage computers',
			devices: 'phones, laptops or consumer gadgets',
			robotics: 'robots or drones'
		}
	},
	gamedev: {
		d: 'video games and game development',
		sub: {
			engines: 'game engines or graphics programming',
			design: 'game design',
			retro: 'retro games or emulation',
			hacks: 'unusual things built inside games, like computers in Minecraft',
			industry: 'game industry news, studios or releases'
		}
	},
	science: {
		d: 'natural science and research',
		sub: {
			physics: 'physics',
			space: 'space exploration or astronomy',
			bio: 'biology, medicine or health research',
			math: 'mathematics',
			climate: 'climate change or energy technology'
		}
	},
	business: {
		d: 'startups and the business of technology',
		sub: {
			startups: 'founding or running a startup',
			funding: 'venture capital or fundraising',
			bigtech: 'big tech companies like Apple, Google, Meta, Microsoft or Amazon',
			saas: 'SaaS business models, pricing or bootstrapping'
		}
	},
	career: {
		d: 'careers and work in tech',
		sub: {
			hiring: 'job hunting, interviews or hiring',
			remote: 'remote work',
			management: 'engineering management or leadership',
			layoffs: 'layoffs or job security',
			learning: 'learning to code or computer science education'
		}
	},
	policy: {
		d: 'law, regulation and government policy',
		sub: {
			eu: 'EU regulation like GDPR, the DMA or the AI Act',
			us: 'US law or government policy',
			antitrust: 'antitrust or competition law',
			copyright: 'copyright, patents or intellectual property',
			speech: 'online speech, moderation or censorship'
		}
	},
	crypto: {
		d: 'cryptocurrency and blockchain',
		sub: {
			bitcoin: 'Bitcoin',
			defi: 'decentralised finance or Ethereum',
			scams: 'crypto scams, collapses or fraud'
		}
	},
	culture: {
		d: 'internet culture, history and ideas',
		sub: {
			history: 'history of computing or technology',
			books: 'books or book reviews',
			essays: 'personal essays or reflections on life',
			design: 'visual design, typography or UX',
			internet: 'online communities or internet culture'
		}
	},
	society: {
		d: 'technology’s impact on society',
		sub: {
			cities: 'cities, housing or transport',
			education: 'schools or universities',
			economy: 'the economy or inflation',
			social: 'social media and its effects'
		}
	}
};

export const broadTopicIds = Object.keys(taxonomy);
const topicNames: Record<string, string> = {
	dev: 'Software development',
	ai: 'AI and machine learning',
	infra: 'Infrastructure',
	data: 'Data',
	security: 'Security and privacy',
	hardware: 'Hardware',
	gamedev: 'Game development',
	science: 'Science',
	business: 'Tech business',
	career: 'Careers',
	policy: 'Law and policy',
	crypto: 'Cryptocurrency',
	culture: 'Culture and ideas',
	society: 'Society',
	'dev/jsts': 'JavaScript and TypeScript',
	'dev/cpp': 'C and C++',
	'dev/devtools': 'Developer tools',
	'dev/oss': 'Open source',
	'dev/web': 'Web development',
	'dev/verification': 'Formal verification',
	'ai/llm': 'Language models',
	'ai/local': 'Local AI',
	'ai/inference': 'AI inference',
	'ai/coding': 'AI coding tools',
	'ai/safety': 'AI safety',
	'infra/db': 'Databases',
	'infra/datacenters': 'Data centers',
	'infra/selfhost': 'Self-hosting',
	'infra/os': 'Operating systems',
	'infra/devops': 'DevOps',
	'infra/perf': 'Performance',
	'data/viz': 'Data visualization',
	'data/eng': 'Data engineering',
	'data/stats': 'Statistics',
	'security/vuln': 'Vulnerabilities',
	'hardware/diy': 'DIY electronics',
	'hardware/gpu': 'GPUs',
	'gamedev/retro': 'Retro games',
	'science/bio': 'Biology and health',
	'business/bigtech': 'Big Tech',
	'business/saas': 'SaaS',
	'policy/eu': 'EU policy',
	'policy/us': 'US policy',
	'crypto/defi': 'DeFi'
};

export function topicLabel(id: string) {
	const value = id.split('/').at(-1) ?? id;
	return topicNames[id] ?? value.charAt(0).toUpperCase() + value.slice(1);
}

export function topicHashtag(id: string) {
	if (id === 'dev/cpp') return '#c_and_cpp';
	if (id === 'hardware/gpu') return '#gpu';
	return `#${topicLabel(id)
		.toLowerCase()
		.replace(/[\s-]+/g, '_')}`;
}

export const topicIds = new Set(
	broadTopicIds.flatMap((id) => [
		id,
		...Object.keys(taxonomy[id].sub).map((child) => `${id}/${child}`)
	])
);

export type StoryTopics = Record<number, string[]>;
export type TopicPreference = 'follow' | 'lower';
export type TopicCatalog = {
	stories: StoryTopics;
	pilot: {
		model: string;
		attempted: number;
		labeled: number;
		inputTokens: number;
		pricePerMillion: number;
	};
};

export function validTopics(value: unknown): string[] {
	return Array.isArray(value)
		? [
				...new Set(value.filter((id): id is string => typeof id === 'string' && topicIds.has(id)))
			].slice(0, 12)
		: [];
}

export const jevModel = 'jev-1.14.0';
export const jevPricePerMillion = 0.042;
