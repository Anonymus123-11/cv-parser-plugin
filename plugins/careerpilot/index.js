import { definitions } from './src/tools.js'

export const name = 'careerpilot'
export const inject = ['tools']

/**
 * Đăng ký ba tool nghề nghiệp: tailor_cv, write_application_letter, prepare_application.
 * Logic nằm ở `src/index.js` để Express API và React UI dùng lại đúng những hàm này.
 */
export function apply(ctx) {
  for (const definition of definitions) ctx.tools.register(definition)
}
