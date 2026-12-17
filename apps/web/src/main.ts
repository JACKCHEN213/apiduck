import ElementPlus, { ElMessage } from 'element-plus'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import 'element-plus/dist/index.css'
import { createPinia } from 'pinia'
import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import './styles/index.css'

const app = createApp(App)

// 全局兜底：组件内未捕获的异常与未处理的 Promise 拒绝
app.config.errorHandler = (error) => {
  console.error(error)
  ElMessage.error(error instanceof Error ? error.message : '页面发生未知错误')
}

window.addEventListener('unhandledrejection', (event) => {
  console.error(event.reason)
  ElMessage.error(event.reason instanceof Error ? event.reason.message : '请求处理失败')
  event.preventDefault()
})

app.use(createPinia())
app.use(router)
app.use(ElementPlus, { locale: zhCn })

app.mount('#app')
