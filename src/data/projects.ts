export interface Project {
  id: string; name: string; category: string; summary: string; detail: string;
  tags: string[]; note: string; links: { label: string; href: string }[];
}
export const projects: Project[] = [
  {
    id: 'learn-to-doc', name: 'ConvertLearnToDoc', category: 'Document workflows',
    summary: 'Tools for moving between Word documents and Microsoft Learn content formats.',
    detail: 'Web and command-line tools convert Word documents to Learn-compatible Markdown and YAML, with experimental support for importing Learn content into Word. File conversion is separate from publishing.',
    tags: ['C#', '.NET', 'Blazor', 'Content tooling'], note: 'Public tooling · Experimental Learn import',
    links: [{ label: 'View ConvertLearnToDoc', href: 'https://github.com/markjulmar/ConvertLearnToDoc' }],
  },
  {
    id: 'docs-orchestration', name: 'Docs Orchestration Agent', category: 'Applied AI',
    summary: 'An experimental approach to documentation workflows grounded in source evidence.',
    detail: 'The system gathers evidence, plans documentation changes, validates Markdown, and produces local artifacts or draft pull requests for review. It explores where agents can assist a workflow while keeping review and validation explicit.',
    tags: ['Python', 'Agent orchestration', 'React', 'Docker / Azure'], note: 'Experimental · Microsoft Hackathon project',
    links: [{ label: 'View Docs Orchestration Agent', href: 'https://github.com/markjulmar/docs-orchestration-agent' }],
  },
  {
    id: 'tapi', name: 'TAPI Libraries', category: 'Systems & integration',
    summary: 'Windows telephony libraries for managed clients and native service providers.',
    detail: 'A collection spanning .NET client wrappers and C++ service-provider development: ATAPI.NET for TAPI 2.x, ITAPI3 for TAPI 3.x clients, and the TSP++ libraries for service providers. These are legacy libraries; the repositories describe their compatibility and support limits.',
    tags: ['C#', 'C++', '.NET', 'Windows / TAPI'], note: 'Legacy libraries',
    links: [
      { label: 'ATAPI.NET', href: 'https://github.com/markjulmar/atapi.net' },
      { label: 'ITAPI3', href: 'https://github.com/markjulmar/itapi3' },
      { label: 'TSP++ 2.0', href: 'https://github.com/markjulmar/tsplib2' },
      { label: 'TSP++ 3.0', href: 'https://github.com/markjulmar/tsplib3' },
    ],
  },
  {
    id: 'dxplus', name: 'DXPlus', category: 'Document automation',
    summary: 'A DocX-based library for creating and editing Word documents from .NET.',
    detail: 'A modified DocX fork that works with paragraphs, tables, images, and charts without requiring Office interop. The project combines document automation with a familiar .NET programming model.',
    tags: ['C#', '.NET 8', 'OpenXML', 'Document automation'], note: 'Open-source library · DocX fork',
    links: [{ label: 'View DXPlus', href: 'https://github.com/markjulmar/DXPlus' }],
  },
];
