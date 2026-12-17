<template>
  <div ref="workbenchRef" class="workbench">
    <header class="workbench-head">
      <div class="head-left">
        <el-button text size="small" @click="goBack">← 项目</el-button>
        <span class="project-name">{{ project?.name ?? id }}</span>
        <el-tag v-if="project" size="small" type="info" effect="plain">
          {{ store.endpoints.length }} 接口
        </el-tag>
        <div class="branch-bar">
          <el-select
            :model-value="store.activeBranchId"
            size="small"
            class="branch-select"
            placeholder="选择分支"
            @change="onSwitchBranch"
          >
            <el-option
              v-for="branch in store.branches"
              :key="branch.id"
              :label="branch.isDefault ? `${branch.name}（默认）` : branch.name"
              :value="branch.id"
            >
              <div class="branch-option">
                <span>{{ branch.isDefault ? `${branch.name}（默认）` : branch.name }}</span>
                <el-button
                  v-if="!branch.isDefault && branch.id !== store.activeBranchId"
                  link
                  size="small"
                  type="danger"
                  @click.stop="removeBranch(branch)"
                >
                  删除
                </el-button>
              </div>
            </el-option>
          </el-select>
          <el-tooltip content="从当前分支新建分支" placement="top">
            <el-button text circle size="small" @click="openCreateBranch">
              <el-icon><Plus /></el-icon>
            </el-button>
          </el-tooltip>
          <el-tooltip content="对比并合并其他分支" placement="top">
            <el-button size="small" :disabled="store.branches.length < 2" @click="branchCompareVisible = true">
              对比合并
            </el-button>
          </el-tooltip>
        </div>
      </div>
      <div class="head-actions">
        <el-select v-model="activeEnvId" size="small" class="env-select" placeholder="选择环境">
          <el-option
            v-for="env in store.environments"
            :key="env.id"
            :label="env.isDefault ? `${env.name}（默认）` : env.name"
            :value="env.id"
          />
        </el-select>
        <el-button size="small" @click="openModelDrawer">
          数据模型（{{ store.models.length }}）
        </el-button>
        <el-button size="small" @click="envDrawerVisible = true">环境与模块</el-button>
        <el-button size="small" @click="docDrawerVisible = true">发布文档</el-button>
        <el-button size="small" @click="testcaseDialogVisible = true">用例管理</el-button>
        <el-button size="small" @click="importDialogVisible = true">导入</el-button>
        <el-dropdown size="small" trigger="click" @command="onExportCommand">
          <el-button size="small">导出</el-button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item command="openapi">导出 OpenAPI 3.0</el-dropdown-item>
              <el-dropdown-item command="swagger">导出 Swagger 2.0</el-dropdown-item>
              <el-dropdown-item command="postman">导出 Postman Collection</el-dropdown-item>
              <el-dropdown-item command="yapi">导出 YApi JSON</el-dropdown-item>
              <el-dropdown-item command="markdown" divided>导出 Markdown</el-dropdown-item>
              <el-dropdown-item command="word">导出 Word 文档</el-dropdown-item>
              <el-dropdown-item command="pdf">导出 PDF 文档</el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
      </div>
    </header>

    <el-alert
      v-if="store.error"
      :title="store.error"
      type="error"
      show-icon
      :closable="false"
      class="workbench-error"
    />

    <div
      class="workbench-body"
      :class="{ 'left-collapsed': leftPaneCollapsed, 'right-collapsed': rightPaneCollapsed }"
    >
      <aside class="pane pane-left" :class="{ collapsed: leftPaneCollapsed }">
        <template v-if="!leftPaneCollapsed">
          <div class="pane-title pane-title-row">
            <span>接口目录</span>
            <div class="tree-actions">
              <el-tooltip content="收起左侧目录" placement="top">
                <el-button text circle size="small" @click="leftPaneCollapsed = true">
                  <el-icon><ArrowLeft /></el-icon>
                </el-button>
              </el-tooltip>
              <el-tooltip content="新建文件夹" placement="top">
                <el-button text circle size="small" @click="openCreateFolder()">
                  <el-icon><FolderAdd /></el-icon>
                </el-button>
              </el-tooltip>
              <el-tooltip content="新建接口" placement="top">
                <el-button text circle size="small" @click="openCreateEndpoint()">
                  <el-icon><Plus /></el-icon>
                </el-button>
              </el-tooltip>
            </div>
          </div>

          <div v-loading="store.loading" class="tree-wrap">
            <el-tree
              v-if="treeData.length"
              :data="treeData"
              node-key="id"
              :props="treeProps"
              :expand-on-click-node="false"
              draggable
              :allow-drop="allowDrop"
              @node-click="onNodeClick"
              @node-drop="onNodeDrop"
            >
              <template #default="{ data }">
                <div class="tree-node">
                  <template v-if="data.type === 'folder'">
                    <el-icon class="node-icon"><Folder /></el-icon>
                    <span class="node-name" :title="data.name">{{ data.name }}</span>
                    <span class="node-actions" @click.stop>
                      <el-tooltip content="在此目录新建接口" placement="top">
                        <el-button link size="small" @click="openCreateEndpoint(data.id)">
                          <el-icon><Plus /></el-icon>
                        </el-button>
                      </el-tooltip>
                      <el-tooltip content="新建子目录" placement="top">
                        <el-button link size="small" @click="openCreateFolder(data.id)">
                          <el-icon><FolderAdd /></el-icon>
                        </el-button>
                      </el-tooltip>
                      <el-tooltip content="删除目录" placement="top">
                        <el-button link size="small" type="danger" @click="removeFolder(data.id)">
                          <el-icon><Delete /></el-icon>
                        </el-button>
                      </el-tooltip>
                    </span>
                  </template>
                  <template v-else>
                    <span class="method-badge" :class="`method-${String(data.method).toLowerCase()}`">
                      {{ data.method }}
                    </span>
                    <span class="node-name" :title="data.name">{{ data.name }}</span>
                    <span class="node-actions" @click.stop>
                      <el-tooltip content="删除接口" placement="top">
                        <el-button link size="small" type="danger" @click="removeEndpoint(data.id)">
                          <el-icon><Delete /></el-icon>
                        </el-button>
                      </el-tooltip>
                    </span>
                  </template>
                </div>
              </template>
            </el-tree>
            <el-empty v-else-if="!store.loading" description="还没有目录或接口" :image-size="60" />
          </div>

          <footer class="tree-footer">
            <span class="muted tree-hint">拖拽节点可排序或移动到目录</span>
            <div v-if="selectedFolderId" class="folder-actions">
              <el-button link size="small" @click="openRenameFolder">重命名</el-button>
              <el-button link size="small" type="danger" @click="removeFolder()">删除</el-button>
            </div>
          </footer>
        </template>
        <button v-else class="pane-rail" title="展开左侧目录" @click="leftPaneCollapsed = false">
          <el-icon><ArrowRight /></el-icon>
        </button>
      </aside>

      <div
        class="pane-resizer pane-resizer--left"
        title="拖动调整左侧栏宽度"
        @mousedown="onResizerMouseDown"
      ></div>

      <section
        v-if="selectedEndpoint"
        v-loading="endpointDetailLoading"
        class="pane pane-center"
      >
        <div class="editor-head">
          <div class="editor-title">
            <span class="method-badge" :class="`method-${draft.method.toLowerCase()}`">
              {{ draft.method }}
            </span>
            <span class="editor-name">{{ draft.name || '未命名接口' }}</span>
            <span class="muted editor-path">{{ draft.path }}</span>
          </div>
          <div class="editor-actions">
            <el-button size="small" type="danger" plain @click="removeEndpoint()">删除</el-button>
            <el-button
              size="small"
              type="primary"
              :loading="saving"
              title="保存（Ctrl/⌘+S）"
              @click="saveEndpoint"
            >
              保存
            </el-button>
          </div>
        </div>

        <div class="editor-body">
          <div v-if="referenceWarnings.length > 0" class="reference-warnings">
            <el-alert type="warning" show-icon :closable="false">
              <template #title>
                <div>
                  <div v-if="unresolvedRefs.length > 0">
                    未解析的模型引用：{{ unresolvedRefs.join('、') }}
                    <span class="muted">（创建对应模型或清理 $ref）</span>
                  </div>
                  <div v-if="cyclicRefs.length > 0">循环引用：{{ cyclicRefs.join('；') }}</div>
                </div>
              </template>
            </el-alert>
          </div>

          <el-tabs v-model="activeTab" class="editor-tabs">
            <el-tab-pane label="基础信息" name="basic">
              <el-form label-width="80px" label-position="left" size="small" @submit.prevent>
                <div class="form-row">
                  <el-form-item label="名称" class="row-item grow">
                    <el-input v-model="draft.name" placeholder="接口名称" />
                  </el-form-item>
                  <el-form-item label="方法" class="row-item method-item">
                    <el-select v-model="draft.method" class="full-width method-select">
                      <el-option v-for="method in HTTP_METHODS" :key="method" :label="method" :value="method" />
                    </el-select>
                  </el-form-item>
                </div>

                <div class="form-row">
                  <el-form-item label="路径" class="row-item grow">
                    <el-input v-model="draft.path" placeholder="/users/:id" />
                  </el-form-item>
                  <el-form-item label="目录" class="row-item">
                    <el-tree-select
                      v-model="draft.folderId"
                      :data="folderOptions"
                      node-key="id"
                      value-key="id"
                      :props="{ label: 'name', children: 'children' }"
                      check-strictly
                      clearable
                      placeholder="根级"
                      class="full-width"
                    />
                  </el-form-item>
                </div>

                <div class="form-row">
                  <el-form-item label="模块" class="row-item">
                    <el-select v-model="draft.moduleId" clearable placeholder="未绑定" class="full-width">
                      <el-option v-for="item in store.modules" :key="item.id" :label="item.name" :value="item.id" />
                    </el-select>
                  </el-form-item>
                  <el-form-item label="状态" class="row-item">
                    <el-select v-model="draft.status" class="full-width">
                      <el-option
                        v-for="option in ENDPOINT_STATUS_OPTIONS"
                        :key="option.value"
                        :label="option.label"
                        :value="option.value"
                      />
                    </el-select>
                  </el-form-item>
                </div>

                <div class="form-row">
                  <el-form-item label="负责人" class="row-item">
                    <el-input v-model="draft.owner" placeholder="可选" />
                  </el-form-item>
                  <el-form-item label="版本" class="row-item">
                    <el-input v-model="draft.version" placeholder="1.0.0" />
                  </el-form-item>
                </div>

                <el-form-item label="标签">
                  <el-select
                    v-model="draft.tags"
                    multiple
                    filterable
                    allow-create
                    default-first-option
                    placeholder="输入后回车创建"
                    class="full-width"
                  />
                </el-form-item>

                <el-form-item label="说明">
                  <el-input
                    v-model="draft.description"
                    type="textarea"
                    :rows="6"
                    placeholder="支持 Markdown"
                    class="full-width"
                  />
                </el-form-item>
              </el-form>
            </el-tab-pane>

            <el-tab-pane label="参数" name="params">
              <el-tabs v-model="activeParamLocation" type="card" class="params-tabs">
                <el-tab-pane label="Query" name="query">
                  <ParamTable v-model="draft.params.query" location="query" />
                </el-tab-pane>
                <el-tab-pane label="Path" name="path">
                  <ParamTable v-model="draft.params.path" location="path" :allow-empty="true" />
                </el-tab-pane>
                <el-tab-pane label="Header" name="header">
                  <ParamTable v-model="draft.params.header" location="header" />
                </el-tab-pane>
                <el-tab-pane label="Cookie" name="cookie">
                  <ParamTable v-model="draft.params.cookie" location="cookie" />
                </el-tab-pane>
              </el-tabs>
            </el-tab-pane>

            <el-tab-pane label="Body" name="body">
              <BodyEditor
                v-model:body-type="draft.bodyType"
                v-model:body-schema="draft.bodySchema"
                :model-names="modelNames"
              />
            </el-tab-pane>

            <el-tab-pane label="响应" name="response">
              <ResponseEditor
                v-model:responses="draft.responses"
                :model-names="modelNames"
              />
            </el-tab-pane>

            <el-tab-pane label="OpenAPI 预览" name="openapi">
              <div class="openapi-preview">
                <div class="toolbar-row">
                  <span class="muted">导出当前接口的 OpenAPI 3.0 片段</span>
                  <el-button size="small" @click="copyOpenApiFragment">复制</el-button>
                </div>
                <JsonEditor
                  :model-value="openapiText"
                  :height="420"
                  language="json"
                  :readonly="true"
                />
              </div>
            </el-tab-pane>
          </el-tabs>
        </div>
      </section>

      <section
        v-else-if="endpointDetailLoading"
        v-loading="true"
        class="pane pane-center pane-loading"
      >
        <span class="muted pane-loading-hint">正在加载接口详情…</span>
      </section>

      <section v-else-if="selectedFolder" class="pane pane-center">
        <div class="editor-head">
          <div class="editor-title">
            <el-icon class="node-icon"><Folder /></el-icon>
            <span class="editor-name">{{ selectedFolder.name }}</span>
            <span class="muted editor-path">目录公共参数</span>
          </div>
          <div class="editor-actions">
            <el-button size="small" type="primary" :loading="saving" @click="saveFolderParams">
              保存公共参数
            </el-button>
          </div>
        </div>
        <div class="editor-body">
          <el-alert
            type="info"
            :closable="false"
            show-icon
            title="以下参数会自动合并到该目录（含子目录）下所有接口的调试请求；接口中的同名参数优先。"
            class="folder-params-tip"
          />
          <el-tabs v-model="folderParamTab" type="card" class="params-tabs">
            <el-tab-pane label="Query" name="query">
              <ParamTable v-model="folderParams.query" location="query" allow-empty />
            </el-tab-pane>
            <el-tab-pane label="Header" name="header">
              <ParamTable v-model="folderParams.header" location="header" allow-empty />
            </el-tab-pane>
            <el-tab-pane label="Cookie" name="cookie">
              <ParamTable v-model="folderParams.cookie" location="cookie" allow-empty />
            </el-tab-pane>
          </el-tabs>
        </div>
      </section>

      <section v-else class="pane pane-center">
        <el-empty
          :description="treeData.length ? '从左侧选择一个接口或目录开始编辑' : '点击左上角 + 新建目录或接口'"
          :image-size="88"
        />
      </section>

      <div
        class="pane-resizer pane-resizer--right"
        title="拖动调整调试面板宽度"
        @mousedown="onRightResizerMouseDown"
      ></div>

      <aside class="pane pane-right" :class="{ collapsed: rightPaneCollapsed }">
        <template v-if="!rightPaneCollapsed">
          <button
            class="pane-collapse-btn pane-collapse-btn--right"
            title="收起调试面板"
            @click="rightPaneCollapsed = true"
          >
            <el-icon><ArrowRight /></el-icon>
          </button>
          <el-tabs v-model="rightPaneTab" class="right-pane-tabs">
            <el-tab-pane label="调试" name="debug">
              <DebugPanel
                ref="debugPanelRef"
                :project-id="props.id"
                :endpoint="selectedEndpoint"
                :environment="activeEnvironment"
                :modules="store.modules"
                :folders="store.folders"
                :models="modelRefEntries"
                :global-variables="store.globalVariables"
                @saved-endpoint="onDebugSavedEndpoint"
              />
            </el-tab-pane>
            <el-tab-pane label="Mock" name="mock">
              <MockPanel
                :project-id="props.id"
                :endpoint="selectedEndpoint"
                :models="modelRefEntries"
              />
            </el-tab-pane>
          </el-tabs>
        </template>
        <button v-else class="pane-rail" title="展开调试面板" @click="rightPaneCollapsed = false">
          <el-icon><ArrowLeft /></el-icon>
        </button>
      </aside>
    </div>

    <!-- 文件夹对话框 -->
    <el-dialog v-model="folderDialogVisible" :title="folderMode === 'create' ? '新建文件夹' : '重命名文件夹'" width="420px">
      <el-form label-width="72px" @submit.prevent>
        <el-form-item label="名称" required>
          <el-input v-model="folderDraft.name" maxlength="40" show-word-limit placeholder="目录名称" />
        </el-form-item>
        <el-form-item v-if="folderMode === 'create'" label="父目录">
          <el-tree-select
            v-model="folderDraft.parentId"
            :data="folderOptions"
            node-key="id"
            value-key="id"
            :props="{ label: 'name', children: 'children' }"
            check-strictly
            clearable
            placeholder="根级"
            class="full-width"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="folderDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="submitFolder">确定</el-button>
      </template>
    </el-dialog>

    <!-- 新建接口对话框 -->
    <el-dialog v-model="endpointDialogVisible" title="新建接口" width="460px">
      <el-form label-width="72px" @submit.prevent>
        <el-form-item label="名称" required>
          <el-input v-model="endpointDraft.name" placeholder="例如：获取用户列表" />
        </el-form-item>
        <div class="form-row">
          <el-form-item label="方法" class="row-item method-item">
            <el-select v-model="endpointDraft.method" class="full-width method-select">
              <el-option v-for="method in HTTP_METHODS" :key="method" :label="method" :value="method" />
            </el-select>
          </el-form-item>
          <el-form-item label="路径" class="row-item grow" required>
            <el-input v-model="endpointDraft.path" placeholder="/users" />
          </el-form-item>
        </div>
        <el-form-item label="目录">
          <span class="muted">{{ endpointFolderLabel }}</span>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="endpointDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="submitEndpoint">创建</el-button>
      </template>
    </el-dialog>

    <!-- 数据模型抽屉 -->
    <el-drawer v-model="modelDrawerVisible" title="数据模型" size="620px">
      <div class="drawer-toolbar">
        <el-button type="primary" size="small" @click="openCreateModel">新建模型</el-button>
      </div>
      <el-table :data="store.models" size="small" empty-text="暂无模型">
        <el-table-column prop="name" label="名称" width="140" show-overflow-tooltip />
        <el-table-column prop="description" label="描述" show-overflow-tooltip />
        <el-table-column label="操作" width="110">
          <template #default="{ row }">
            <el-button link size="small" @click="openEditModel(row)">编辑</el-button>
            <el-button link size="small" type="danger" @click="removeModel(row)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>
      <p v-if="cyclicModelRefs.length > 0" class="drawer-hint warning">
        循环引用：{{ cyclicModelRefs.join('；') }}
      </p>
    </el-drawer>

    <!-- 模型编辑对话框 -->
    <el-dialog v-model="modelDialogVisible" :title="modelEditingId ? '编辑模型' : '新建模型'" width="720px" append-to-body>
      <el-form label-width="72px" @submit.prevent>
        <el-form-item label="名称" required>
          <el-input v-model="modelForm.name" placeholder="例如：User" />
        </el-form-item>
        <el-form-item label="描述">
          <el-input v-model="modelForm.description" placeholder="可选" />
        </el-form-item>
      </el-form>

      <el-tabs v-model="modelTab" class="model-tabs">
        <el-tab-pane label="字段树" name="tree">
          <div class="model-sample-bar">
            <el-button size="small" @click="modelSampleVisible = true">
              <el-icon><DocumentAdd /></el-icon> 从 JSON 样例导入
            </el-button>
          </div>
          <SchemaFieldTree
            :schema="modelForm.schema"
            :model-names="modelNames"
            :depth="0"
            :is-root="true"
            name="model"
            @update:schema="(s) => { modelForm.schema = s }"
          />
        </el-tab-pane>
        <el-tab-pane label="JSON" name="json">
          <div class="model-sample-bar">
            <el-button size="small" @click="syncModelJsonFromTree">从字段树同步</el-button>
            <el-button size="small" type="primary" plain @click="syncModelTreeFromJson">写入字段树</el-button>
          </div>
          <JsonEditor
            v-model="modelForm.schemaText"
            :height="320"
            language="json"
          />
        </el-tab-pane>
      </el-tabs>

      <template #footer>
        <el-button @click="modelDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="saveModel">保存</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="modelSampleVisible" title="从 JSON 样例推断" width="560px" append-to-body>
      <JsonEditor
        v-model="modelSampleText"
        :height="240"
        language="json"
      />
      <template #footer>
        <el-button @click="modelSampleVisible = false">取消</el-button>
        <el-button type="primary" @click="applyModelSample">推断</el-button>
      </template>
    </el-dialog>

    <!-- 环境与模块抽屉 -->
    <el-drawer v-model="envDrawerVisible" title="环境与模块" size="640px">
      <section class="drawer-section">
        <div class="drawer-section-head">
          <h3>模块</h3>
          <el-button size="small" @click="openCreateModule">新建模块</el-button>
        </div>
        <el-table :data="store.modules" size="small" empty-text="暂无模块">
          <el-table-column prop="name" label="名称" width="150" />
          <el-table-column prop="baseUrl" label="Base URL" show-overflow-tooltip />
          <el-table-column label="操作" width="110">
            <template #default="{ row }">
              <el-button link size="small" @click="openEditModule(row)">编辑</el-button>
              <el-button link size="small" type="danger" @click="removeModule(row)">删除</el-button>
            </template>
          </el-table-column>
        </el-table>
      </section>

      <section class="drawer-section">
        <div class="drawer-section-head">
          <h3>环境</h3>
          <el-button size="small" @click="openCreateEnv">新建环境</el-button>
        </div>
        <el-table :data="store.environments" size="small" empty-text="暂无环境">
          <el-table-column prop="name" label="名称" width="150" />
          <el-table-column label="默认" width="80">
            <template #default="{ row }">
              <el-tag v-if="row.isDefault" size="small" type="success">默认</el-tag>
              <el-button v-else link size="small" @click="setDefaultEnv(row)">设为默认</el-button>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="110">
            <template #default="{ row }">
              <el-button link size="small" @click="openEditEnv(row)">编辑</el-button>
              <el-button link size="small" type="danger" @click="removeEnv(row)">删除</el-button>
            </template>
          </el-table-column>
        </el-table>
      </section>
    </el-drawer>

    <PublishDrawer
      v-model="docDrawerVisible"
      :project-id="props.id"
      :project-name="project?.name ?? props.id"
    />

    <ImportDialog
      v-model="importDialogVisible"
      :project-id="props.id"
      @imported="onImported"
    />

    <TestcaseManageDialog
      v-model="testcaseDialogVisible"
      :project-id="props.id"
    />

    <BranchCompareDialog
      v-model="branchCompareVisible"
      :project-id="props.id"
      :target-branch-id="store.activeBranchId"
      :branches="store.branches"
      @merged="onBranchMerged"
    />

    <el-dialog v-model="branchDialogVisible" title="新建分支" width="440px" append-to-body>
      <el-form label-width="76px" @submit.prevent>
        <el-form-item label="分支名" required>
          <el-input
            v-model="branchForm.name"
            maxlength="40"
            show-word-limit
            placeholder="例如：feature/user-center"
            @keyup.enter="submitBranch"
          />
        </el-form-item>
        <el-form-item label="来源">
          <span class="muted">
            {{ store.activeBranch?.name ?? 'main' }}（深拷贝当前分支的目录、接口与模型）
          </span>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="branchDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="submitBranch">创建并切换</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="envDialogVisible" :title="envEditingId ? '编辑环境' : '新建环境'" width="560px" append-to-body>
      <el-form label-width="88px" size="small" @submit.prevent>
        <el-form-item label="名称" required>
          <el-input v-model="envForm.name" placeholder="例如：开发环境" />
        </el-form-item>
        <el-form-item label="默认环境">
          <el-switch v-model="envForm.isDefault" />
        </el-form-item>
        <el-form-item v-for="item in store.modules" :key="item.id" :label="item.name">
          <el-input v-model="envForm.baseUrls[item.id]" placeholder="https://api.example.com" />
        </el-form-item>
        <el-form-item label="变量">
          <el-input
            v-model="envForm.variablesText"
            type="textarea"
            :rows="6"
            placeholder="{&quot;token&quot;: &quot;xxx&quot;}"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="envDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="saveEnv">保存</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="moduleDialogVisible" :title="moduleEditingId ? '编辑模块' : '新建模块'" width="460px" append-to-body>
      <el-form label-width="88px" size="small" @submit.prevent>
        <el-form-item label="名称" required>
          <el-input v-model="moduleForm.name" placeholder="例如：用户服务" />
        </el-form-item>
        <el-form-item label="Base URL">
          <el-input v-model="moduleForm.baseUrl" placeholder="https://api.example.com" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="moduleDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="saveModule">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import {
  buildOpenApiFragment,
  collectModelRefs,
  detectCyclicModelRefs,
  ENDPOINT_STATUS_OPTIONS,
  findUnresolvedModelRefs,
  HTTP_METHODS,
  inferSchemaFromSample,
  parseJsonSample,
} from '@apiduck/shared'
import type {
  BranchInfo,
  BranchMergeResult,
  DataModelInput,
  DataModelSummary,
  Endpoint,
  EndpointParams,
  EndpointStatus,
  Environment,
  HttpMethod,
  ImportSummary,
  JsonSchema,
  ModelSchemaEntry,
  TreePosition,
} from '@apiduck/shared'
import { ArrowLeft, ArrowRight, Delete, DocumentAdd, Folder, FolderAdd, Plus } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'

import { createBranch, deleteBranch, switchBranch } from '@/api/branches'
import BodyEditor from '@/components/BodyEditor.vue'
import BranchCompareDialog from '@/components/BranchCompareDialog.vue'
import DebugPanel from '@/components/DebugPanel.vue'
import ImportDialog from '@/components/ImportDialog.vue'
import JsonEditor from '@/components/JsonEditor.vue'
import MockPanel from '@/components/MockPanel.vue'
import ParamTable from '@/components/ParamTable.vue'
import PublishDrawer from '@/components/PublishDrawer.vue'
import TestcaseManageDialog from '@/components/TestcaseManageDialog.vue'
import ResponseEditor from '@/components/ResponseEditor.vue'
import SchemaFieldTree from '@/components/SchemaFieldTree.vue'

import {
  createEndpoint,
  createEnvironment,
  createFolder,
  createModel,
  createModule,
  deleteEndpoint,
  deleteEnvironment,
  deleteFolder,
  deleteModel,
  deleteModule,
  reorderTree,
  updateEndpoint,
  updateEnvironment,
  updateFolder,
  updateModel,
  updateModule,
} from '@/api/workspace'
import { fetchExport, type ExportFormat } from '@/api/transfer'
import { useWorkspaceStore } from '@/stores/workspace'

interface TreeNodeData {
  id: string
  name: string
  type: 'folder' | 'endpoint'
  method?: HttpMethod
  sort: number
  children?: TreeNodeData[]
}

interface FolderOption {
  id: string
  name: string
  children: FolderOption[]
}

interface TreeDropNode {
  level: number
  data: Record<string, unknown>
  parent: TreeDropNode | null
  childNodes: TreeDropNode[]
}

function nodeOf(node: TreeDropNode): TreeNodeData {
  return node.data as unknown as TreeNodeData
}

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

/** 保存时丢弃名称为空的参数占位行 */
function cleanParams(params: EndpointParams): EndpointParams {
  const pick = (rows: EndpointParams['query']) =>
    deepClone(rows.filter((row) => row.name.trim()))
  return {
    query: pick(params.query),
    path: pick(params.path),
    header: pick(params.header),
    cookie: pick(params.cookie),
  }
}

function createEmptyParams(): EndpointParams {
  return { query: [], path: [], header: [], cookie: [] }
}

const props = defineProps<{ id: string }>()
const router = useRouter()
const store = useWorkspaceStore()

const project = computed(() => store.project)
const treeProps = { label: 'name', children: 'children' } as const

const selectedEndpointId = ref<string | null>(null)
const selectedFolderId = ref<string | null>(null)
const selectedEndpoint = computed(
  () => store.detailOf?.(selectedEndpointId.value) ?? null,
)
const endpointDetailLoading = ref(false)
let detailRequestId = 0

// 左侧目录栏可拖动调整宽度（持久化到 localStorage）
const LEFT_PANE_WIDTH_KEY = 'apiduck:leftPaneWidth'
const LEFT_PANE_MIN = 200
const LEFT_PANE_MAX = 600
const workbenchRef = ref<HTMLElement | null>(null)
const leftPaneWidth = ref(280)
function applyLeftPaneWidth() {
  workbenchRef.value?.style.setProperty('--left-pane-width', `${leftPaneWidth.value}px`)
}
let resizerDragging = false
let resizerStartX = 0
let resizerStartW = 0
function onResizerMouseDown(e: MouseEvent) {
  resizerDragging = true
  resizerStartX = e.clientX
  resizerStartW = leftPaneWidth.value
  document.addEventListener('mousemove', onResizerMouseMove)
  document.addEventListener('mouseup', onResizerMouseUp)
  document.body.style.cursor = 'col-resize'
  document.body.style.userSelect = 'none'
}
function onResizerMouseMove(e: MouseEvent) {
  if (!resizerDragging) return
  const w = Math.min(
    LEFT_PANE_MAX,
    Math.max(LEFT_PANE_MIN, resizerStartW + (e.clientX - resizerStartX)),
  )
  leftPaneWidth.value = w
  applyLeftPaneWidth()
}
function onResizerMouseUp() {
  if (!resizerDragging) return
  resizerDragging = false
  document.removeEventListener('mousemove', onResizerMouseMove)
  document.removeEventListener('mouseup', onResizerMouseUp)
  document.body.style.cursor = ''
  document.body.style.userSelect = ''
  localStorage.setItem(LEFT_PANE_WIDTH_KEY, String(leftPaneWidth.value))
}

// 右侧调试/Mock 面板可拖动调整宽度（持久化到 localStorage）
const RIGHT_PANE_WIDTH_KEY = 'apiduck:rightPaneWidth'
const RIGHT_PANE_MIN = 320
const RIGHT_PANE_MAX = 720
const rightPaneWidth = ref(440)
function applyRightPaneWidth() {
  workbenchRef.value?.style.setProperty('--right-pane-width', `${rightPaneWidth.value}px`)
}
let rightResizerDragging = false
let rightResizerStartX = 0
let rightResizerStartW = 0
function onRightResizerMouseDown(e: MouseEvent) {
  rightResizerDragging = true
  rightResizerStartX = e.clientX
  rightResizerStartW = rightPaneWidth.value
  document.addEventListener('mousemove', onRightResizerMouseMove)
  document.addEventListener('mouseup', onRightResizerMouseUp)
  document.body.style.cursor = 'col-resize'
  document.body.style.userSelect = 'none'
}
function onRightResizerMouseMove(e: MouseEvent) {
  if (!rightResizerDragging) return
  const w = Math.min(
    RIGHT_PANE_MAX,
    Math.max(RIGHT_PANE_MIN, rightResizerStartW - (e.clientX - rightResizerStartX)),
  )
  rightPaneWidth.value = w
  applyRightPaneWidth()
}
function onRightResizerMouseUp() {
  if (!rightResizerDragging) return
  rightResizerDragging = false
  document.removeEventListener('mousemove', onRightResizerMouseMove)
  document.removeEventListener('mouseup', onRightResizerMouseUp)
  document.body.style.cursor = ''
  document.body.style.userSelect = ''
  localStorage.setItem(RIGHT_PANE_WIDTH_KEY, String(rightPaneWidth.value))
}

// 左侧 / 右侧面板收起状态（持久化到 localStorage）
const LEFT_PANE_COLLAPSED_KEY = 'apiduck:leftPaneCollapsed'
const RIGHT_PANE_COLLAPSED_KEY = 'apiduck:rightPaneCollapsed'
const leftPaneCollapsed = ref(localStorage.getItem(LEFT_PANE_COLLAPSED_KEY) === '1')
const rightPaneCollapsed = ref(localStorage.getItem(RIGHT_PANE_COLLAPSED_KEY) === '1')
watch(leftPaneCollapsed, (v) =>
  localStorage.setItem(LEFT_PANE_COLLAPSED_KEY, v ? '1' : '0'),
)
watch(rightPaneCollapsed, (v) =>
  localStorage.setItem(RIGHT_PANE_COLLAPSED_KEY, v ? '1' : '0'),
)

watch(
  selectedEndpointId,
  async (id) => {
    if (!id) return
    void store.ensureModelSchemas().catch(() => {})
    if (store.detailOf?.(id)) return
    const requestId = ++detailRequestId
    endpointDetailLoading.value = true
    try {
      await store.loadEndpointDetail(id)
    } catch (cause) {
      if (requestId === detailRequestId) ElMessage.error(errorMessage(cause))
    } finally {
      if (requestId === detailRequestId) endpointDetailLoading.value = false
    }
  },
  { immediate: true },
)
const selectedFolder = computed(
  () => store.folders.find((item) => item.id === selectedFolderId.value) ?? null,
)

const folderParamTab = ref<'query' | 'header' | 'cookie'>('query')
const folderParams = reactive<EndpointParams>(createEmptyParams())

watch(
  [() => selectedFolder.value?.id, () => selectedFolder.value?.params],
  () => {
    const params = selectedFolder.value?.params ?? createEmptyParams()
    folderParams.query = deepClone(params.query)
    folderParams.path = deepClone(params.path)
    folderParams.header = deepClone(params.header)
    folderParams.cookie = deepClone(params.cookie)
  },
  { immediate: true },
)

const activeEnvId = ref('')
const activeEnvironment = computed(
  () => store.environments.find((item) => item.id === activeEnvId.value) ?? null,
)
const rightPaneTab = ref<'debug' | 'mock'>('debug')

// ============ 统一 draft ============
const activeTab = ref<'basic' | 'params' | 'body' | 'response' | 'openapi'>('basic')
const activeParamLocation = ref<'query' | 'path' | 'header' | 'cookie'>('query')

const draft = reactive<Endpoint>(createDraft())

function createDraft(): Endpoint {
  return {
    id: '',
    projectId: props.id,
    folderId: null,
    moduleId: null,
    name: '',
    method: 'GET' as HttpMethod,
    path: '',
    status: 'developing' as EndpointStatus,
    owner: null,
    tags: [],
    description: '',
    params: createEmptyParams(),
    bodyType: 'none',
    bodySchema: {},
    responses: [],
    examples: {},
    version: '1.0.0',
    sort: 0,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }
}

watch(selectedEndpoint, (endpoint) => {
  if (!endpoint) {
    Object.assign(draft, createDraft())
    return
  }
  Object.assign(draft, deepClone(endpoint))
  // 确保 reactive 内部的深引用也更新
  draft.params = deepClone(endpoint.params)
  draft.bodySchema = deepClone(endpoint.bodySchema)
  draft.responses = deepClone(endpoint.responses)
  draft.tags = [...endpoint.tags]
})

// ============ 模型名列表 ============
const modelNames = computed(() => store.models.map((m) => m.name))

// ============ 引用告警 ============
const allSchemaRefs = computed(() => {
  const refs: string[] = []
  refs.push(...collectModelRefs(draft.bodySchema))
  for (const response of draft.responses) refs.push(...collectModelRefs(response.schema))
  return [...new Set(refs)]
})

const unresolvedRefs = computed(() =>
  findUnresolvedModelRefs(allSchemaRefs.value, modelNames.value),
)

const modelRefEntries = computed<ModelSchemaEntry[]>(() =>
  store.models.map((model) => ({
    name: model.name,
    schema: store.modelSchemas?.[model.name] ?? { type: 'object', properties: {} },
  })),
)

const cyclicModelRefs = computed(() => detectCyclicModelRefs(modelRefEntries.value))

const cyclicRefs = computed(() => {
  const cycles: string[] = []
  // 只关心当前接口引用的模型之间的循环
  const relevantNames = new Set(allSchemaRefs.value)
  const relevantEntries = modelRefEntries.value.filter((m) => relevantNames.has(m.name))
  cycles.push(...detectCyclicModelRefs(relevantEntries))
  return cycles
})

const referenceWarnings = computed(() => {
  const list: string[] = []
  if (unresolvedRefs.value.length > 0) list.push('unresolved')
  if (cyclicRefs.value.length > 0) list.push('cyclic')
  return list
})

// ============ OpenAPI 预览 ============
const openapiText = computed(() => {
  if (!selectedEndpoint.value) return ''
  try {
    const fragment = buildOpenApiFragment(draft as Endpoint)
    return JSON.stringify(fragment, null, 2)
  } catch (cause) {
    return `// 生成失败：${cause instanceof Error ? cause.message : String(cause)}`
  }
})

async function copyOpenApiFragment(): Promise<void> {
  if (!openapiText.value) return
  try {
    await navigator.clipboard.writeText(openapiText.value)
    ElMessage.success('已复制到剪贴板')
  } catch {
    ElMessage.warning('复制失败，请手动选择')
  }
}

// ============ 目录树 ============
const treeData = computed<TreeNodeData[]>(() => {
  const folderNodes = new Map<string, TreeNodeData>()
  for (const folder of store.folders) {
    folderNodes.set(folder.id, {
      id: folder.id,
      name: folder.name,
      type: 'folder',
      sort: folder.sort,
      children: [],
    })
  }

  const roots: TreeNodeData[] = []
  for (const folder of store.folders) {
    const node = folderNodes.get(folder.id)
    if (!node) continue
    const parent = folder.parentId ? folderNodes.get(folder.parentId) : null
    if (parent) parent.children?.push(node)
    else roots.push(node)
  }

  for (const endpoint of store.endpoints) {
    const node: TreeNodeData = {
      id: endpoint.id,
      name: endpoint.name,
      type: 'endpoint',
      method: endpoint.method,
      sort: endpoint.sort,
    }
    const parent = endpoint.folderId ? folderNodes.get(endpoint.folderId) : null
    if (parent) parent.children?.push(node)
    else roots.push(node)
  }

  const sortNodes = (nodes: TreeNodeData[]): void => {
    nodes.sort((a, b) => {
      if (a.sort !== b.sort) return a.sort - b.sort
      if (a.type !== b.type) return a.type === 'folder' ? -1 : 1
      return a.name.localeCompare(b.name, 'zh-CN')
    })
    for (const node of nodes) {
      if (node.children) sortNodes(node.children)
    }
  }
  sortNodes(roots)
  return roots
})

const folderOptions = computed<FolderOption[]>(() => {
  const map = new Map<string, FolderOption>()
  for (const folder of store.folders) {
    map.set(folder.id, { id: folder.id, name: folder.name, children: [] })
  }
  const roots: FolderOption[] = []
  for (const folder of store.folders) {
    const node = map.get(folder.id)
    if (!node) continue
    const parent = folder.parentId ? map.get(folder.parentId) : null
    if (parent) parent.children.push(node)
    else roots.push(node)
  }
  return roots
})

const endpointFolderLabel = computed(() => {
  if (!endpointFolderId.value) return '根级'
  const folder = store.folders.find((item) => item.id === endpointFolderId.value)
  return folder ? folder.name : '根级'
})

const saving = ref(false)

// ============ 分支 ============
const branchDialogVisible = ref(false)
const branchCompareVisible = ref(false)
const branchForm = reactive({ name: '' })

function openCreateBranch(): void {
  branchForm.name = ''
  branchDialogVisible.value = true
}

function clearSelection(): void {
  selectedEndpointId.value = null
  selectedFolderId.value = null
}

function selectFirstEndpoint(): void {
  if (store.endpoints.length === 0) {
    clearSelection()
    return
  }
  selectedEndpointId.value = store.endpoints[0].id
  selectedFolderId.value = store.endpoints[0].folderId
}

/** 刷新后尽量保留当前选中项，找不到则回退到第一个接口 */
async function reloadKeepingSelection(): Promise<void> {
  const endpointId = selectedEndpointId.value
  const folderId = selectedFolderId.value
  await store.reload()
  if (endpointId && store.endpoints.some((item) => item.id === endpointId)) return
  if (folderId && store.folders.some((item) => item.id === folderId)) {
    selectedEndpointId.value = null
    return
  }
  selectFirstEndpoint()
}

async function onSwitchBranch(branchId: string): Promise<void> {
  if (!branchId || branchId === store.activeBranchId) return
  try {
    const branch = await switchBranch(props.id, branchId)
    clearSelection()
    await store.reload()
    selectFirstEndpoint()
    ElMessage.success(`已切换到分支「${branch.name}」`)
  } catch (cause) {
    ElMessage.error(errorMessage(cause))
    await store.reload()
  }
}

async function submitBranch(): Promise<void> {
  const name = branchForm.name.trim()
  if (!name) {
    ElMessage.warning('请输入分支名称')
    return
  }
  saving.value = true
  try {
    const branch = await createBranch(props.id, {
      name,
      sourceBranchId: store.activeBranchId,
    })
    await switchBranch(props.id, branch.id)
    clearSelection()
    await store.reload()
    selectFirstEndpoint()
    branchDialogVisible.value = false
    ElMessage.success(`已创建并切换到分支「${branch.name}」`)
  } catch (cause) {
    ElMessage.error(errorMessage(cause))
  } finally {
    saving.value = false
  }
}

async function removeBranch(branch: BranchInfo): Promise<void> {
  try {
    await ElMessageBox.confirm(
      `删除分支「${branch.name}」？该分支下的目录、接口与模型会一并删除。`,
      '删除分支',
      { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  try {
    await deleteBranch(props.id, branch.id)
    await store.reload()
    ElMessage.success(`分支「${branch.name}」已删除`)
  } catch (cause) {
    ElMessage.error(errorMessage(cause))
  }
}

async function onBranchMerged(result: BranchMergeResult): Promise<void> {
  await reloadKeepingSelection()
  ElMessage.success(`已合并 ${result.applied} 项变更`)
}

watch(
  () => store.environments,
  (list) => {
    if (list.length === 0) {
      activeEnvId.value = ''
      return
    }
    if (!list.some((item) => item.id === activeEnvId.value)) {
      activeEnvId.value = (list.find((item) => item.isDefault) ?? list[0]).id
    }
  },
  { immediate: true },
)

function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : '操作失败'
}

function goBack(): void {
  void router.push('/projects')
}

function onNodeClick(data: TreeNodeData): void {
  if (data.type === 'folder') {
    selectedFolderId.value = data.id
    selectedEndpointId.value = null
    return
  }
  selectedEndpointId.value = data.id
  const endpoint = store.endpoints.find((item) => item.id === data.id)
  selectedFolderId.value = endpoint?.folderId ?? null
}

function allowDrop(
  _dragging: TreeDropNode,
  dropNode: TreeDropNode,
  type: 'prev' | 'inner' | 'next',
): boolean {
  if (type === 'inner') return nodeOf(dropNode).type === 'folder'
  const parent = dropNode.parent
  return !parent || parent.level === 0 || nodeOf(parent).type === 'folder'
}

async function onNodeDrop(
  dragging: TreeDropNode,
  dropNode: TreeDropNode,
  dropType: string,
): Promise<void> {
  const parent = dropType === 'inner' ? dropNode : dropNode.parent
  if (!parent) return

  const parentId = parent.level === 0 ? null : nodeOf(parent).id
  const nodes: TreePosition[] = parent.childNodes.map((child, index) => {
    const data = nodeOf(child)
    return { id: data.id, type: data.type, parentId, sort: index }
  })

  try {
    await reorderTree(props.id, nodes)
    await store.reload()
    if (nodeOf(dragging).type === 'endpoint') selectedFolderId.value = parentId
    ElMessage.success('目录已更新')
  } catch (cause) {
    ElMessage.error(errorMessage(cause))
    await store.reload()
  }
}

// ============ 保存 ============
async function onDebugSavedEndpoint(created: Endpoint): Promise<void> {
  store.setEndpointDetail(created)
  await store.reload()
  selectedEndpointId.value = created.id
  selectedFolderId.value = created.folderId
}

async function saveEndpoint(): Promise<void> {
  const endpoint = selectedEndpoint.value
  if (!endpoint) return
  if (!draft.name.trim()) {
    ElMessage.warning('请输入接口名称')
    activeTab.value = 'basic'
    return
  }
  if (!draft.path.trim()) {
    ElMessage.warning('请输入接口路径')
    activeTab.value = 'basic'
    return
  }

  saving.value = true
  try {
    const updated = await updateEndpoint(endpoint.id, {
      name: draft.name.trim(),
      method: draft.method,
      path: draft.path.trim(),
      folderId: draft.folderId ?? null,
      moduleId: draft.moduleId ?? null,
      status: draft.status,
      owner: draft.owner?.trim() || null,
      tags: [...draft.tags],
      description: draft.description,
      params: cleanParams(draft.params),
      bodyType: draft.bodyType,
      bodySchema: deepClone(draft.bodySchema),
      responses: deepClone(draft.responses),
      version: draft.version || '1.0.0',
    })
    store.setEndpointDetail(updated)
    await store.reload()
    selectedFolderId.value = draft.folderId ?? null
    ElMessage.success('接口已保存')
  } catch (cause) {
    ElMessage.error(errorMessage(cause))
  } finally {
    saving.value = false
  }
}

async function removeEndpoint(endpointId?: string): Promise<void> {
  const endpoint = endpointId
    ? store.endpoints.find((item) => item.id === endpointId)
    : selectedEndpoint.value
  if (!endpoint) return
  try {
    await ElMessageBox.confirm(`删除接口「${endpoint.name}」？`, '删除接口', {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消',
    })
  } catch {
    return
  }
  try {
    await deleteEndpoint(endpoint.id)
    if (selectedEndpointId.value === endpoint.id) {
      selectedEndpointId.value = null
      selectedFolderId.value = endpoint.folderId
    }
    await store.reload()
    ElMessage.success('接口已删除')
  } catch (cause) {
    ElMessage.error(errorMessage(cause))
  }
}

// ============ 文件夹 ============
const folderDialogVisible = ref(false)
const folderMode = ref<'create' | 'rename'>('create')
const folderEditingId = ref<string | null>(null)
const folderDraft = reactive({ name: '', parentId: null as string | null })

function openCreateFolder(parentId: string | null = selectedFolderId.value): void {
  folderMode.value = 'create'
  folderEditingId.value = null
  folderDraft.name = ''
  folderDraft.parentId = parentId
  folderDialogVisible.value = true
}

function openRenameFolder(): void {
  const folder = store.folders.find((item) => item.id === selectedFolderId.value)
  if (!folder) return
  folderMode.value = 'rename'
  folderEditingId.value = folder.id
  folderDraft.name = folder.name
  folderDialogVisible.value = true
}

async function submitFolder(): Promise<void> {
  if (!folderDraft.name.trim()) {
    ElMessage.warning('请输入文件夹名称')
    return
  }
  saving.value = true
  try {
    if (folderMode.value === 'create') {
      const created = await createFolder(props.id, {
        name: folderDraft.name.trim(),
        parentId: folderDraft.parentId,
      })
      selectedFolderId.value = created.id
    } else if (folderEditingId.value) {
      await updateFolder(folderEditingId.value, { name: folderDraft.name.trim() })
    }
    folderDialogVisible.value = false
    await store.reload()
    ElMessage.success(folderMode.value === 'create' ? '文件夹已创建' : '文件夹已重命名')
  } catch (cause) {
    ElMessage.error(errorMessage(cause))
  } finally {
    saving.value = false
  }
}

async function saveFolderParams(): Promise<void> {
  const folder = selectedFolder.value
  if (!folder) return
  saving.value = true
  try {
    await updateFolder(folder.id, { params: cleanParams(folderParams) })
    await store.reload()
    ElMessage.success('目录公共参数已保存')
  } catch (cause) {
    ElMessage.error(errorMessage(cause))
  } finally {
    saving.value = false
  }
}

async function removeFolder(folderId?: string): Promise<void> {
  const targetId = folderId ?? selectedFolderId.value
  const folder = store.folders.find((item) => item.id === targetId)
  if (!folder) return
  try {
    await ElMessageBox.confirm(
      `删除文件夹「${folder.name}」？其中的接口与所有子目录（含接口）都会一并删除，无法恢复。`,
      '删除文件夹',
      { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  try {
    const result = await deleteFolder(folder.id)
    if (selectedFolderId.value === folder.id) selectedFolderId.value = null
    await store.reload()
    // 选中的接口可能已随目录一并删除，回退到第一个接口
    if (
      selectedEndpointId.value &&
      !store.endpoints.some((item) => item.id === selectedEndpointId.value)
    ) {
      const first = store.endpoints[0] ?? null
      selectedEndpointId.value = first?.id ?? null
      selectedFolderId.value = first?.folderId ?? null
    }
    ElMessage.success(
      result.endpoints > 0
        ? `文件夹已删除，同时移除 ${result.endpoints} 个接口`
        : '文件夹已删除',
    )
  } catch (cause) {
    ElMessage.error(errorMessage(cause))
  }
}

// ============ 新建接口 ============
const endpointDialogVisible = ref(false)
const endpointDraft = reactive({ name: '', method: 'GET' as HttpMethod, path: '' })
const endpointFolderId = ref<string | null>(null)

function openCreateEndpoint(folderId: string | null = selectedFolderId.value): void {
  endpointFolderId.value = folderId
  endpointDraft.name = ''
  endpointDraft.method = 'GET'
  endpointDraft.path = ''
  endpointDialogVisible.value = true
}

async function submitEndpoint(): Promise<void> {
  if (!endpointDraft.name.trim()) {
    ElMessage.warning('请输入接口名称')
    return
  }
  if (!endpointDraft.path.trim()) {
    ElMessage.warning('请输入接口路径')
    return
  }
  saving.value = true
  try {
    const created = await createEndpoint(props.id, {
      name: endpointDraft.name.trim(),
      method: endpointDraft.method,
      path: endpointDraft.path.trim(),
      folderId: endpointFolderId.value,
      moduleId: store.modules[0]?.id ?? null,
    })
    endpointDialogVisible.value = false
    store.setEndpointDetail(created)
    selectedEndpointId.value = created.id
    await store.reload()
    ElMessage.success('接口已创建')
  } catch (cause) {
    ElMessage.error(errorMessage(cause))
  } finally {
    saving.value = false
  }
}

// ============ 模型 ============
const modelDrawerVisible = ref(false)
const modelDialogVisible = ref(false)
const modelEditingId = ref<string | null>(null)
const modelTab = ref<'tree' | 'json'>('tree')
const modelForm = reactive({
  name: '',
  description: '',
  schema: { type: 'object', properties: {} } as JsonSchema,
  schemaText: '{}',
})
const modelSampleVisible = ref(false)
const modelSampleText = ref('')

function openCreateModel(): void {
  modelEditingId.value = null
  modelForm.name = ''
  modelForm.description = ''
  modelForm.schema = { type: 'object', properties: {} }
  modelForm.schemaText = JSON.stringify(modelForm.schema, null, 2)
  modelTab.value = 'tree'
  modelDialogVisible.value = true
}

async function openModelDrawer(): Promise<void> {
  modelDrawerVisible.value = true
  try {
    await store.ensureModelSchemas()
  } catch (cause) {
    ElMessage.error(errorMessage(cause))
  }
}

async function openEditModel(row: Record<string, unknown>): Promise<void> {
  const model = row as unknown as DataModelSummary
  try {
    await store.ensureModelSchemas()
  } catch (cause) {
    ElMessage.error(errorMessage(cause))
    return
  }
  const schema = store.modelSchemas?.[model.name] ?? { type: 'object', properties: {} }
  modelEditingId.value = model.id
  modelForm.name = model.name
  modelForm.description = model.description
  modelForm.schema = deepClone(schema)
  modelForm.schemaText = JSON.stringify(schema, null, 2)
  modelTab.value = 'tree'
  modelDialogVisible.value = true
}

function syncModelJsonFromTree(): void {
  modelForm.schemaText = JSON.stringify(modelForm.schema, null, 2)
}

function syncModelTreeFromJson(): void {
  try {
    const parsed = JSON.parse(modelForm.schemaText) as unknown
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new Error('Schema 必须是 JSON 对象')
    }
    modelForm.schema = parsed as JsonSchema
    ElMessage.success('已从 JSON 写入字段树')
  } catch (cause) {
    ElMessage.error(`解析失败：${cause instanceof Error ? cause.message : String(cause)}`)
  }
}

function applyModelSample(): void {
  try {
    const sample = parseJsonSample(modelSampleText.value)
    const inferred = inferSchemaFromSample(sample)
    modelForm.schema = inferred
    modelForm.schemaText = JSON.stringify(inferred, null, 2)
    modelSampleVisible.value = false
    ElMessage.success('Schema 已推断')
  } catch (cause) {
    ElMessage.error(errorMessage(cause))
  }
}

function validateModel(): JsonSchema | null {
  if (modelTab.value === 'json') {
    try {
      const parsed = JSON.parse(modelForm.schemaText) as unknown
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        ElMessage.error('Schema 必须是 JSON 对象')
        return null
      }
      return parsed as JsonSchema
    } catch (cause) {
      ElMessage.error(`JSON 解析失败：${errorMessage(cause)}`)
      return null
    }
  }
  return modelForm.schema
}

async function saveModel(): Promise<void> {
  if (!modelForm.name.trim()) {
    ElMessage.warning('请输入模型名称')
    return
  }
  const schema = validateModel()
  if (!schema) return

  const input: DataModelInput = {
    name: modelForm.name.trim(),
    description: modelForm.description.trim(),
    schema,
  }

  saving.value = true
  try {
    if (modelEditingId.value) {
      await updateModel(modelEditingId.value, input)
    } else {
      await createModel(props.id, input)
    }
    modelDialogVisible.value = false
    store.invalidateModelSchemas()
    await store.reload()
    ElMessage.success('模型已保存')
  } catch (cause) {
    ElMessage.error(errorMessage(cause))
  } finally {
    saving.value = false
  }
}

async function removeModel(row: Record<string, unknown>): Promise<void> {
  const model = row as unknown as DataModelSummary
  try {
    await ElMessageBox.confirm(`删除模型「${model.name}」？引用它的接口会保留 $ref 字符串。`, '删除模型', {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消',
    })
  } catch {
    return
  }
  try {
    await deleteModel(model.id)
    store.invalidateModelSchemas()
    await store.reload()
    ElMessage.success('模型已删除')
  } catch (cause) {
    ElMessage.error(errorMessage(cause))
  }
}

// ============ 环境与模块 ============
const envDrawerVisible = ref(false)
const docDrawerVisible = ref(false)
const importDialogVisible = ref(false)
const testcaseDialogVisible = ref(false)
const debugPanelRef = ref<InstanceType<typeof DebugPanel> | null>(null)
const envDialogVisible = ref(false)
const envEditingId = ref<string | null>(null)
const envForm = reactive({
  name: '',
  isDefault: false,
  baseUrls: {} as Record<string, string>,
  variablesText: '{}',
})

function openCreateEnv(): void {
  envEditingId.value = null
  envForm.name = ''
  envForm.isDefault = store.environments.length === 0
  envForm.baseUrls = {}
  envForm.variablesText = '{}'
  envDialogVisible.value = true
}

function openEditEnv(row: Record<string, unknown>): void {
  const env = row as unknown as Environment
  envEditingId.value = env.id
  envForm.name = env.name
  envForm.isDefault = env.isDefault
  envForm.baseUrls = { ...env.baseUrls }
  envForm.variablesText = JSON.stringify(env.variables, null, 2)
  envDialogVisible.value = true
}

async function saveEnv(): Promise<void> {
  if (!envForm.name.trim()) {
    ElMessage.warning('请输入环境名称')
    return
  }
  let variables: Record<string, string> = {}
  try {
    const parsed = JSON.parse(envForm.variablesText) as unknown
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new Error('变量必须是 JSON 对象')
    }
    variables = parsed as Record<string, string>
  } catch (cause) {
    ElMessage.error(`变量 JSON 解析失败：${errorMessage(cause)}`)
    return
  }

  saving.value = true
  try {
    if (envEditingId.value) {
      await updateEnvironment(envEditingId.value, {
        name: envForm.name.trim(),
        isDefault: envForm.isDefault,
        baseUrls: envForm.baseUrls,
        variables,
      })
    } else {
      await createEnvironment(props.id, {
        name: envForm.name.trim(),
        isDefault: envForm.isDefault,
        baseUrls: envForm.baseUrls,
        variables,
      })
    }
    envDialogVisible.value = false
    await store.reload()
    ElMessage.success('环境已保存')
  } catch (cause) {
    ElMessage.error(errorMessage(cause))
  } finally {
    saving.value = false
  }
}

async function removeEnv(row: Record<string, unknown>): Promise<void> {
  const env = row as unknown as Environment
  try {
    await ElMessageBox.confirm(`删除环境「${env.name}」？`, '删除环境', {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消',
    })
  } catch {
    return
  }
  try {
    await deleteEnvironment(env.id)
    await store.reload()
    ElMessage.success('环境已删除')
  } catch (cause) {
    ElMessage.error(errorMessage(cause))
  }
}

async function setDefaultEnv(row: Record<string, unknown>): Promise<void> {
  const env = row as unknown as Environment
  try {
    await updateEnvironment(env.id, { isDefault: true })
    await store.reload()
    ElMessage.success(`已将「${env.name}」设为默认环境`)
  } catch (cause) {
    ElMessage.error(errorMessage(cause))
  }
}

const moduleDialogVisible = ref(false)
const moduleEditingId = ref<string | null>(null)
const moduleForm = reactive({ name: '', baseUrl: '' })

function openCreateModule(): void {
  moduleEditingId.value = null
  moduleForm.name = ''
  moduleForm.baseUrl = ''
  moduleDialogVisible.value = true
}

function openEditModule(row: Record<string, unknown>): void {
  const module_ = row as unknown as { id: string; name: string; baseUrl: string | null }
  moduleEditingId.value = module_.id
  moduleForm.name = module_.name
  moduleForm.baseUrl = module_.baseUrl ?? ''
  moduleDialogVisible.value = true
}

async function saveModule(): Promise<void> {
  if (!moduleForm.name.trim()) {
    ElMessage.warning('请输入模块名称')
    return
  }
  saving.value = true
  try {
    if (moduleEditingId.value) {
      await updateModule(moduleEditingId.value, {
        name: moduleForm.name.trim(),
        baseUrl: moduleForm.baseUrl.trim() || null,
      })
    } else {
      await createModule(props.id, {
        name: moduleForm.name.trim(),
        baseUrl: moduleForm.baseUrl.trim() || null,
      })
    }
    moduleDialogVisible.value = false
    await store.reload()
    ElMessage.success('模块已保存')
  } catch (cause) {
    ElMessage.error(errorMessage(cause))
  } finally {
    saving.value = false
  }
}

async function removeModule(row: Record<string, unknown>): Promise<void> {
  const module_ = row as unknown as { id: string; name: string }
  try {
    await ElMessageBox.confirm(`删除模块「${module_.name}」？关联接口会保留但不再绑定模块。`, '删除模块', {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消',
    })
  } catch {
    return
  }
  try {
    await deleteModule(module_.id)
    await store.reload()
    ElMessage.success('模块已删除')
  } catch (cause) {
    ElMessage.error(errorMessage(cause))
  }
}

// ============ 导入 / 导出 ============
async function onImported(summary: ImportSummary): Promise<void> {
  await store.reload()
  if (!selectedEndpointId.value && store.endpoints.length > 0) {
    selectedEndpointId.value = store.endpoints[0].id
    selectedFolderId.value = store.endpoints[0].folderId
  }
  ElMessage.success(
    `已导入「${summary.title}」：接口 +${summary.endpoints.created}，模型 +${summary.models.created}`,
  )
}

async function onExportCommand(command: string): Promise<void> {
  try {
    const { filename, blob } = await fetchExport(props.id, command as ExportFormat)
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
    ElMessage.success(`已导出 ${filename}`)
  } catch (cause) {
    ElMessage.error(errorMessage(cause))
  }
}

// ============ 快捷键 ============
function onGlobalKeydown(event: KeyboardEvent): void {
  const modifier = event.metaKey || event.ctrlKey
  if (!modifier) return

  if (event.key.toLowerCase() === 's') {
    if (!selectedEndpoint.value) return
    event.preventDefault()
    if (!saving.value) void saveEndpoint()
    return
  }

  if (event.key === 'Enter' && rightPaneTab.value === 'debug') {
    event.preventDefault()
    void debugPanelRef.value?.send()
  }
}

onMounted(() => {
  window.addEventListener('keydown', onGlobalKeydown)
  const savedLeft = Number(localStorage.getItem(LEFT_PANE_WIDTH_KEY))
  if (!Number.isNaN(savedLeft) && savedLeft >= LEFT_PANE_MIN && savedLeft <= LEFT_PANE_MAX) {
    leftPaneWidth.value = savedLeft
  }
  applyLeftPaneWidth()
  const savedRight = Number(localStorage.getItem(RIGHT_PANE_WIDTH_KEY))
  if (
    !Number.isNaN(savedRight) &&
    savedRight >= RIGHT_PANE_MIN &&
    savedRight <= RIGHT_PANE_MAX
  ) {
    rightPaneWidth.value = savedRight
  }
  applyRightPaneWidth()
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onGlobalKeydown)
  document.removeEventListener('mousemove', onResizerMouseMove)
  document.removeEventListener('mouseup', onResizerMouseUp)
  document.removeEventListener('mousemove', onRightResizerMouseMove)
  document.removeEventListener('mouseup', onRightResizerMouseUp)
})

onMounted(async () => {
  // 旧开发态标签页可能持有过期 store 实例（缺方法/字段），直接整页刷新完成升级
  if (typeof (store as unknown as { detailOf?: unknown }).detailOf !== 'function') {
    window.location.reload()
    return
  }
  await store.load(props.id)
  if (!selectedEndpointId.value && store.endpoints.length > 0) {
    const first = store.endpoints[0]
    selectedEndpointId.value = first.id
    selectedFolderId.value = first.folderId
  }
})
</script>

<style scoped>
.workbench-error {
  margin: 8px 16px 0;
}

.pane-loading {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 240px;
}

.pane-loading-hint {
  font-size: 13px;
}

.head-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.branch-bar {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-left: 8px;
}

.branch-select {
  width: 156px;
}

.branch-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
}

.pane-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-block: 8px;
}

.tree-actions {
  display: flex;
  align-items: center;
  gap: 2px;
}

.tree-wrap {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 8px 10px;
}

.pane-resizer {
  background: var(--ap-surface);
  cursor: col-resize;
  position: relative;
}

/* 扩大可点击热区，避免 5px 细条不好抓 */
.pane-resizer::before {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  left: -2px;
  right: -2px;
}

.pane-resizer:hover {
  background: var(--el-color-primary, #409eff);
}

.tree-node {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1;
  min-width: 0;
  padding-right: 4px;
}

.node-actions {
  display: flex;
  align-items: center;
  margin-left: auto;
  max-width: 0;
  overflow: hidden;
  opacity: 0;
  pointer-events: none;
  transition: max-width 0.15s ease, opacity 0.15s ease;
}

.tree-node:hover .node-actions,
.node-actions:focus-within {
  max-width: 240px;
  opacity: 1;
  pointer-events: auto;
}

.node-actions :deep(.el-button) {
  padding: 0 3px;
  height: 20px;
}

.folder-params-tip {
  margin-bottom: 10px;
}

.node-icon {
  color: var(--ap-text-muted);
}

.node-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.method-badge {
  flex-shrink: 0;
  min-width: 44px;
  text-align: center;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.4px;
  padding: 1px 5px;
  border-radius: 4px;
  color: #fff;
  background: #8a919f;
}

.method-get { background: #2f9e44; }
.method-post { background: #1f6feb; }
.method-put { background: #d9480f; }
.method-patch { background: #9c36b5; }
.method-delete { background: #e03131; }
.method-head, .method-options { background: #495057; }

.tree-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 12px;
  border-top: 1px solid var(--ap-border);
  min-height: 36px;
}

.tree-hint { font-size: 11px; }

.folder-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}

.editor-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--ap-border);
}

.editor-title {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.editor-name {
  font-weight: 600;
  font-size: 15px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.editor-path {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
}

.editor-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.editor-body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 12px 18px 24px;
}

.editor-tabs :deep(.el-tabs__content) {
  padding-top: 16px;
}

.form-row {
  display: flex;
  gap: 12px;
}

.row-item {
  flex: 1;
  min-width: 0;
}

/* 方法选择器按内容定宽，窄屏下不再被压缩导致 OPTIONS 等选项看不全 */
.method-item {
  flex: 0 0 auto;
}

.method-select {
  min-width: 108px;
}

.method-select :deep(.el-select__selected-item) {
  font-size: 12px;
  white-space: nowrap;
}

.row-item.grow {
  flex: 2;
}

.full-width {
  width: 100%;
}

.reference-warnings {
  margin-bottom: 12px;
}

.reference-warnings :deep(.el-alert__content) {
  font-size: 12px;
}

.params-tabs :deep(.el-tabs__nav-wrap::after) {
  height: 1px;
}

.params-tabs :deep(.el-tabs__item) {
  padding: 0 16px;
}

.openapi-preview {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.openapi-preview .toolbar-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.drawer-toolbar {
  display: flex;
  justify-content: flex-end;
  margin-bottom: 12px;
}

.drawer-hint {
  margin-top: 12px;
  font-size: 12px;
  line-height: 1.6;
}

.drawer-hint.warning {
  color: #d4380d;
}

.drawer-section {
  margin-bottom: 24px;
}

.drawer-section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}

.drawer-section-head h3 {
  font-size: 14px;
  font-weight: 600;
}

.model-tabs :deep(.el-tabs__content) {
  padding-top: 12px;
}

.model-sample-bar {
  display: flex;
  gap: 8px;
  margin-bottom: 12px;
}

.right-pane-tabs {
  height: 100%;
  display: flex;
  flex-direction: column;
}

.right-pane-tabs :deep(.el-tabs__header) {
  margin: 0;
  flex-shrink: 0;
}

/* 右侧面板标签与容器左边缘之间留一点间距，避免首个标签紧贴边线 */
.right-pane-tabs :deep(.el-tabs__nav-wrap) {
  padding-left: 12px;
}

.right-pane-tabs :deep(.el-tabs__content) {
  flex: 1;
  min-height: 0;
  overflow: hidden;
}

.right-pane-tabs :deep(.el-tab-pane) {
  height: 100%;
}

/* 面板收起/展开 */
.pane-right {
  position: relative;
}

.pane-left.collapsed,
.pane-right.collapsed {
  padding: 0;
}

/* 收起后整条面板变成一根可点击展开的手柄条 */
.pane-rail {
  flex: 1;
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: none;
  background: var(--ap-surface);
  color: var(--ap-text-muted);
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease;
}

.pane-rail:hover {
  background: var(--ap-hover-bg, #f0f2f5);
  color: var(--el-color-primary, #409eff);
}

/* 展开态时浮在面板角上的收起按钮 */
.pane-collapse-btn {
  position: absolute;
  z-index: 3;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--ap-text-muted);
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease;
}

.pane-collapse-btn:hover {
  background: var(--ap-hover-bg, #f0f2f5);
  color: var(--el-color-primary, #409eff);
}

.pane-collapse-btn--right {
  top: 7px;
  right: 8px;
}
</style>
