/**
 * Từ vựng IT dùng cho cả hai phía: tách JD và tách CV.
 *
 * Mọi kỹ năng đều có `canonical` (cách viết chuẩn để so sánh và hiển thị) và `aliases`
 * (các cách viết gặp trong JD/CV Việt Nam). So khớp là lexical: một JD mô tả kỹ năng
 * mà không gọi tên thì không được tính — hạn chế này được ghi trong README.
 */

/** @typedef {{ canonical: string, aliases: string[], family: string }} Skill */

/** @type {Skill[]} */
export const SKILLS = [
  // Ngôn ngữ
  { canonical: 'C#', aliases: ['c#', 'csharp', 'c sharp'], family: 'language' },
  { canonical: '.NET', aliases: ['dotnet', '.net', '.net core', 'net core', 'netcore', 'asp.net', 'asp net', 'asp.net core', 'entity framework', 'ef core'], family: 'framework' },
  { canonical: 'Java', aliases: ['java', 'java 8', 'java 11', 'java 17'], family: 'language' },
  { canonical: 'Spring Boot', aliases: ['spring boot', 'springboot', 'spring'], family: 'framework' },
  { canonical: 'Node.js', aliases: ['node.js', 'nodejs', 'node js'], family: 'language' },
  { canonical: 'TypeScript', aliases: ['typescript', 'ts'], family: 'language' },
  { canonical: 'JavaScript', aliases: ['javascript', 'js', 'es6', 'ecmascript'], family: 'language' },
  { canonical: 'Python', aliases: ['python', 'py'], family: 'language' },
  { canonical: 'Go', aliases: ['golang', 'go lang', 'go'], family: 'language' },
  { canonical: 'PHP', aliases: ['php', 'laravel'], family: 'language' },
  { canonical: 'Ruby', aliases: ['ruby', 'rails', 'ruby on rails'], family: 'language' },
  { canonical: 'Rust', aliases: ['rust'], family: 'language' },
  { canonical: 'C++', aliases: ['c++', 'cpp'], family: 'language' },
  { canonical: 'C', aliases: ['c language', 'ngôn ngữ c'], family: 'language' },
  { canonical: 'SQL', aliases: ['sql', 't-sql', 'tsql', 'pl/sql', 'plsql'], family: 'language' },
  { canonical: 'Kotlin', aliases: ['kotlin'], family: 'language' },
  { canonical: 'Swift', aliases: ['swift'], family: 'language' },
  { canonical: 'Dart', aliases: ['dart'], family: 'language' },
  { canonical: 'Scala', aliases: ['scala'], family: 'language' },
  { canonical: 'Bash', aliases: ['bash', 'shell script', 'shell scripting'], family: 'language' },
  { canonical: 'PowerShell', aliases: ['powershell', 'pwsh'], family: 'language' },

  // Backend / framework
  { canonical: 'Express', aliases: ['express', 'express.js', 'expressjs'], family: 'framework' },
  { canonical: 'NestJS', aliases: ['nestjs', 'nest.js'], family: 'framework' },
  { canonical: 'Django', aliases: ['django'], family: 'framework' },
  { canonical: 'FastAPI', aliases: ['fastapi'], family: 'framework' },
  { canonical: 'Flask', aliases: ['flask'], family: 'framework' },
  { canonical: 'gRPC', aliases: ['grpc', 'protobuf'], family: 'framework' },
  { canonical: 'GraphQL', aliases: ['graphql'], family: 'framework' },
  { canonical: 'REST API', aliases: ['rest api', 'restful', 'rest', 'api rest'], family: 'practice' },
  { canonical: 'Microservices', aliases: ['microservice', 'microservices', 'kiến trúc microservice'], family: 'practice' },
  { canonical: 'Message Queue', aliases: ['kafka', 'rabbitmq', 'message queue', 'message broker', 'sqs'], family: 'infrastructure' },
  { canonical: 'Redis', aliases: ['redis', 'memcached'], family: 'infrastructure' },
  { canonical: 'Elasticsearch', aliases: ['elasticsearch', 'elastic search', 'opensearch'], family: 'infrastructure' },

  // Frontend
  { canonical: 'React', aliases: ['react', 'reactjs', 'react.js'], family: 'frontend' },
  { canonical: 'Next.js', aliases: ['next.js', 'nextjs'], family: 'frontend' },
  { canonical: 'Vue', aliases: ['vue', 'vuejs', 'vue.js', 'nuxt'], family: 'frontend' },
  { canonical: 'Angular', aliases: ['angular', 'angularjs'], family: 'frontend' },
  { canonical: 'HTML/CSS', aliases: ['html', 'css', 'scss', 'sass', 'html5', 'css3'], family: 'frontend' },
  { canonical: 'TailwindCSS', aliases: ['tailwind', 'tailwindcss'], family: 'frontend' },
  { canonical: 'Redux', aliases: ['redux', 'zustand', 'mobx'], family: 'frontend' },
  { canonical: 'Responsive Design', aliases: ['responsive', 'responsive design'], family: 'frontend' },

  // Cơ sở dữ liệu
  { canonical: 'SQL Server', aliases: ['sql server', 'mssql', 'microsoft sql server'], family: 'database' },
  { canonical: 'PostgreSQL', aliases: ['postgresql', 'postgres', 'pgsql'], family: 'database' },
  { canonical: 'MySQL', aliases: ['mysql', 'mariadb'], family: 'database' },
  { canonical: 'MongoDB', aliases: ['mongodb', 'mongo'], family: 'database' },
  { canonical: 'Oracle', aliases: ['oracle db', 'oracle database', 'plsql'], family: 'database' },
  { canonical: 'DynamoDB', aliases: ['dynamodb'], family: 'database' },
  { canonical: 'ORM', aliases: ['orm', 'dapper', 'hibernate', 'sequelize', 'prisma', 'typeorm'], family: 'database' },

  // Hạ tầng / DevOps
  { canonical: 'Docker', aliases: ['docker', 'dockerfile', 'container'], family: 'devops' },
  { canonical: 'Kubernetes', aliases: ['kubernetes', 'k8s'], family: 'devops' },
  { canonical: 'CI/CD', aliases: ['ci/cd', 'cicd', 'continuous integration', 'continuous delivery', 'github actions', 'gitlab ci', 'jenkins'], family: 'devops' },
  { canonical: 'AWS', aliases: ['aws', 'amazon web services', 'ec2', 's3', 'lambda'], family: 'cloud' },
  { canonical: 'Azure', aliases: ['azure', 'microsoft azure'], family: 'cloud' },
  { canonical: 'GCP', aliases: ['gcp', 'google cloud'], family: 'cloud' },
  { canonical: 'Linux', aliases: ['linux', 'ubuntu', 'centos'], family: 'devops' },
  { canonical: 'Nginx', aliases: ['nginx', 'apache'], family: 'devops' },
  { canonical: 'Terraform', aliases: ['terraform', 'infrastructure as code', 'iac'], family: 'devops' },
  { canonical: 'Monitoring', aliases: ['grafana', 'prometheus', 'datadog', 'monitoring', 'observability'], family: 'devops' },

  // Kiểm thử / chất lượng
  { canonical: 'Unit Testing', aliases: ['unit test', 'unit testing', 'xunit', 'nunit', 'jest', 'vitest', 'pytest', 'junit'], family: 'testing' },
  { canonical: 'Integration Testing', aliases: ['integration test', 'integration testing', 'e2e test', 'end-to-end test', 'playwright', 'cypress', 'selenium'], family: 'testing' },
  { canonical: 'TDD', aliases: ['tdd', 'test driven development'], family: 'testing' },
  { canonical: 'Code Review', aliases: ['code review', 'review code'], family: 'practice' },

  // Kiến trúc / quy trình
  { canonical: 'OOP', aliases: ['oop', 'object oriented', 'hướng đối tượng'], family: 'practice' },
  { canonical: 'SOLID', aliases: ['solid', 'design pattern', 'design patterns'], family: 'practice' },
  { canonical: 'DDD', aliases: ['ddd', 'domain driven design'], family: 'practice' },
  { canonical: 'Clean Architecture', aliases: ['clean architecture', 'layered architecture', 'hexagonal'], family: 'practice' },
  { canonical: 'Agile/Scrum', aliases: ['agile', 'scrum', 'kanban', 'sprint'], family: 'practice' },
  { canonical: 'System Design', aliases: ['system design', 'thiết kế hệ thống', 'scalability', 'high availability'], family: 'practice' },
  { canonical: 'Performance Optimization', aliases: ['performance', 'optimization', 'tối ưu hiệu năng', 'caching'], family: 'practice' },
  { canonical: 'Security', aliases: ['security', 'bảo mật', 'oauth', 'jwt', 'authentication', 'authorization'], family: 'practice' },
  { canonical: 'Git', aliases: ['git', 'github', 'gitlab', 'bitbucket', 'version control'], family: 'tool' },
  { canonical: 'Jira', aliases: ['jira', 'confluence'], family: 'tool' },
  { canonical: 'Figma', aliases: ['figma', 'sketch', 'adobe xd'], family: 'tool' },

  // Dữ liệu / AI
  { canonical: 'Machine Learning', aliases: ['machine learning', 'ml', 'deep learning', 'học máy'], family: 'data' },
  { canonical: 'Data Analysis', aliases: ['data analysis', 'phân tích dữ liệu', 'pandas', 'numpy'], family: 'data' },
  { canonical: 'Power BI', aliases: ['power bi', 'tableau', 'looker'], family: 'data' },
  { canonical: 'ETL', aliases: ['etl', 'data pipeline', 'airflow'], family: 'data' },

  // Mobile
  { canonical: 'React Native', aliases: ['react native'], family: 'mobile' },
  { canonical: 'Flutter', aliases: ['flutter'], family: 'mobile' },
  { canonical: 'Android', aliases: ['android'], family: 'mobile' },
  { canonical: 'iOS', aliases: ['ios', 'swiftui', 'uikit'], family: 'mobile' },

  // Kỹ năng mềm hay xuất hiện trong JD Việt Nam
  { canonical: 'Teamwork', aliases: ['teamwork', 'làm việc nhóm', 'team work'], family: 'soft' },
  { canonical: 'Communication', aliases: ['communication', 'giao tiếp'], family: 'soft' },
  { canonical: 'Problem Solving', aliases: ['problem solving', 'giải quyết vấn đề'], family: 'soft' },
  { canonical: 'English', aliases: ['english', 'tiếng anh', 'toeic', 'ielts'], family: 'soft' },
  { canonical: 'Japanese', aliases: ['japanese', 'tiếng nhật', 'jlpt', 'n2', 'n3'], family: 'soft' },
];

/** Họ vị trí, dùng để so role của JD với role trong CV. */
export const ROLE_FAMILIES = [
  { id: 'backend', label: 'Backend Developer', patterns: ['backend', 'back-end', 'back end', 'server side', 'api developer', 'lập trình backend'] },
  { id: 'frontend', label: 'Frontend Developer', patterns: ['frontend', 'front-end', 'front end', 'ui developer', 'react developer', 'lập trình frontend'] },
  { id: 'fullstack', label: 'Fullstack Developer', patterns: ['fullstack', 'full-stack', 'full stack'] },
  { id: 'mobile', label: 'Mobile Developer', patterns: ['mobile', 'android developer', 'ios developer', 'flutter'] },
  { id: 'devops', label: 'DevOps Engineer', patterns: ['devops', 'sre', 'platform engineer', 'infrastructure engineer'] },
  { id: 'data', label: 'Data Engineer', patterns: ['data engineer', 'data analyst', 'data scientist', 'machine learning engineer'] },
  { id: 'qa', label: 'QA Engineer', patterns: ['qa', 'qc', 'tester', 'test engineer', 'quality assurance'] },
  { id: 'embedded', label: 'Embedded Engineer', patterns: ['embedded', 'firmware', 'iot'] },
];

/** Bậc kinh nghiệm theo thứ tự tăng dần. */
export const SENIORITY_LADDER = ['intern', 'fresher', 'junior', 'mid', 'senior', 'lead'];

/** Từ khoá nhận diện bậc kinh nghiệm. */
export const SENIORITY_PATTERNS = [
  { level: 'lead', patterns: ['lead', 'principal', 'head of', 'trưởng nhóm', 'tech lead', 'team lead', 'manager'] },
  { level: 'senior', patterns: ['senior', 'sr.', 'sr ', 'cao cấp', 'chuyên gia'] },
  { level: 'mid', patterns: ['middle', 'mid-level', 'mid level', 'trung cấp'] },
  { level: 'junior', patterns: ['junior', 'jr.', 'sơ cấp'] },
  { level: 'fresher', patterns: ['fresher', 'fresh graduate', 'mới tốt nghiệp'] },
  { level: 'intern', patterns: ['intern', 'internship', 'thực tập', 'thực tập sinh'] },
];

/** Thành phố / hình thức làm việc hay gặp. */
export const LOCATIONS = [
  { canonical: 'Hồ Chí Minh', patterns: ['hồ chí minh', 'ho chi minh', 'hcm', 'sài gòn', 'saigon', 'tp.hcm', 'tphcm'] },
  { canonical: 'Hà Nội', patterns: ['hà nội', 'ha noi', 'hn', 'hanoi'] },
  { canonical: 'Đà Nẵng', patterns: ['đà nẵng', 'da nang', 'danang'] },
  { canonical: 'Cần Thơ', patterns: ['cần thơ', 'can tho'] },
  { canonical: 'Bình Dương', patterns: ['bình dương', 'binh duong'] },
  { canonical: 'Remote', patterns: ['remote', 'làm việc từ xa', 'work from home', 'wfh'] },
  { canonical: 'Hybrid', patterns: ['hybrid', 'linh hoạt'] },
];

/** Ngôn ngữ tự nhiên được yêu cầu trong JD. */
export const LANGUAGE_REQUIREMENTS = [
  { canonical: 'English', patterns: ['english', 'tiếng anh', 'toeic', 'ielts'] },
  { canonical: 'Japanese', patterns: ['japanese', 'tiếng nhật', 'jlpt'] },
  { canonical: 'Korean', patterns: ['korean', 'tiếng hàn', 'topik'] },
  { canonical: 'Chinese', patterns: ['chinese', 'tiếng trung', 'hsk'] },
];

/** Chuẩn hoá để so sánh: bỏ dấu tiếng Việt, gộp khoảng trắng, lowercase. */
export function normalize(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Escape ký tự regex. */
function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Tìm một alias trong text đã chuẩn hoá, theo biên từ.
 * `c#`, `.net`, `c++` cần biên đặc biệt vì không phải chữ cái.
 * @param {string} haystack văn bản đã chuẩn hoá
 * @param {string} alias
 */
export function aliasMatches(haystack, alias) {
  const needle = normalize(alias);
  if (needle === '') return false;
  const startsWord = /[a-z0-9]/.test(needle[0]);
  const endsWord = /[a-z0-9]/.test(needle[needle.length - 1]);
  const head = startsWord ? '(?<![a-z0-9])' : '(?<![a-z0-9])';
  const tail = endsWord ? '(?![a-z0-9+#])' : '(?![a-z0-9])';
  const pattern = new RegExp(`${head}${escapeRegExp(needle)}${tail}`, 'g');
  return pattern.test(haystack);
}

/**
 * Đếm số lần một alias xuất hiện.
 * @param {string} haystack
 * @param {string} alias
 */
export function aliasCount(haystack, alias) {
  const needle = normalize(alias);
  if (needle === '') return 0;
  const startsWord = /[a-z0-9]/.test(needle[0]);
  const endsWord = /[a-z0-9]/.test(needle[needle.length - 1]);
  const head = startsWord ? '(?<![a-z0-9])' : '(?<![a-z0-9])';
  const tail = endsWord ? '(?![a-z0-9+#])' : '(?![a-z0-9])';
  const pattern = new RegExp(`${head}${escapeRegExp(needle)}${tail}`, 'g');
  const found = haystack.match(pattern);
  return found === null ? 0 : found.length;
}

/** Bảng tra nhanh canonical → Skill. */
export const SKILL_BY_CANONICAL = new Map(SKILLS.map((skill) => [skill.canonical, skill]))

/**
 * Một kỹ năng chuẩn (theo `canonical`) có được nêu trong văn bản đã chuẩn hoá không.
 * So theo **mọi alias**, nên "TOEIC 700" được tính là English và "Kafka" được tính là
 * Message Queue — đúng như cách JD và CV thật viết.
 *
 * @param {string} normalizedText văn bản đã qua `normalize`
 * @param {string} canonical
 */
export function skillPresent(normalizedText, canonical) {
  if (normalizedText === '' || typeof canonical !== 'string' || canonical === '') return false
  const skill = SKILL_BY_CANONICAL.get(canonical)
  const aliases = skill === undefined ? [canonical] : [skill.canonical, ...skill.aliases]
  return aliases.some((alias) => aliasCount(normalizedText, alias) > 0)
};
