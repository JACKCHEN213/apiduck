<template>
  <div class="app-shell">
    <header class="app-header">
      <RouterLink class="brand" to="/projects">
        <span class="brand-mark">A</span>
        <span class="brand-name">Apiduck</span>
        <span class="brand-sub">API 工作台</span>
      </RouterLink>

      <nav class="app-nav">
        <RouterLink class="nav-link" to="/projects">项目</RouterLink>
      </nav>

      <div class="header-right">
        <el-select class="env-select" size="small" disabled placeholder="选择环境（Phase 3）" />
        <el-tag size="small" type="info" effect="plain">本地模式</el-tag>
      </div>
    </header>

    <main class="app-main">
      <RouterView />
    </main>
  </div>
</template>

<script setup lang="ts">
import { RouterLink, RouterView } from 'vue-router'
</script>

<style scoped>
.app-header {
  display: flex;
  align-items: center;
  gap: 24px;
  height: var(--ap-header-height);
  padding: 0 20px;
  background: var(--ap-surface);
  border-bottom: 1px solid var(--ap-border);
  flex-shrink: 0;
}

.brand {
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.brand-mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 8px;
  background: linear-gradient(135deg, #1f6feb, #7aa8ff);
  color: #fff;
  font-weight: 700;
  align-self: center;
}

.brand-name {
  font-size: 17px;
  font-weight: 700;
  letter-spacing: 0.2px;
}

.brand-sub {
  font-size: 12px;
  color: var(--ap-text-muted);
}

.app-nav {
  display: flex;
  gap: 16px;
  flex: 1;
}

.nav-link {
  color: var(--ap-text-muted);
  padding: 6px 2px;
  border-bottom: 2px solid transparent;
}

.nav-link.router-link-active {
  color: var(--ap-primary);
  border-bottom-color: var(--ap-primary);
}

.header-right {
  display: flex;
  align-items: center;
  gap: 10px;
}

.env-select {
  width: 180px;
}
</style>
