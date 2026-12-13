# M00 签名基线与入口归属

按包 ID 查原贡献组与局部 ID，新键前两段为受信发布者和逻辑 ID。分类为主类，覆盖见最后一列。[基线源码与回归测试候选行号](v3-references.json) 按标识及驼峰词扫描，普通词需人工复核，不能当作迁移完成证明。

|编号|包|平台|新键|主入口|主类|领域|验收场景及例外|
|---|---|---|---|---|---|---|---|
|P01|task-search|all|suyh1/task-search/features/task-search-v1|features/task-search-v1|experience.interaction|DevKit|查找并打开 DevKit 内的操作|
|P02|code-format|all|suyh1/code-format/tools/code-format|tools/code-format|task.transform|代码|格式化源码|
|P03|frontend-performance|all|suyh1/frontend-performance/tools/source-map|tools/cpu-profile|task.analyze|代码、性能|定位异常、分析采样及体积差异|
|P03|frontend-performance|all|suyh1/frontend-performance/tools/cpu-profile|tools/cpu-profile|task.analyze|代码、性能|定位异常、分析采样及体积差异|
|P03|frontend-performance|all|suyh1/frontend-performance/tools/bundle-size|tools/cpu-profile|task.analyze|代码、性能|定位异常、分析采样及体积差异|
|P04|git|all|suyh1/git/workspaces/git|workspaces/git|task.manage|代码、协作|维护代码版本与分支|
|P05|java-diagnostics|all|suyh1/java-diagnostics/tools/thread-dump|tools/thread-dump|task.analyze|代码、性能|定位运行时问题。jar-inspect 和 maven-path 归 task.lookup|
|P05|java-diagnostics|all|suyh1/java-diagnostics/tools/gc-pauses|tools/thread-dump|task.analyze|代码、性能|定位运行时问题。jar-inspect 和 maven-path 归 task.lookup|
|P05|java-diagnostics|all|suyh1/java-diagnostics/tools/jar-inspect|tools/thread-dump|task.analyze|代码、性能|定位运行时问题。jar-inspect 和 maven-path 归 task.lookup|
|P05|java-diagnostics|all|suyh1/java-diagnostics/tools/maven-path|tools/thread-dump|task.analyze|代码、性能|定位运行时问题。jar-inspect 和 maven-path 归 task.lookup|
|P06|project-archive|all|suyh1/project-archive/workspaces/project-archive|workspaces/project-archive|task.transform|代码、文件|将项目转成压缩包|
|P07|protobuf|all|suyh1/protobuf/tools/proto-diff|tools/proto-diff|task.verify|代码、数据|检查消息兼容性|
|P08|excel|all|suyh1/excel/tools/excel-inspect|tools/excel-inspect|task.lookup|数据、文档|查看工作簿结构及内容|
|P09|geography|all|suyh1/geography/tools/geo-coordinates|tools/geo-coordinates|task.analyze|地理、数据|计算距离与方位。coord-convert 归 task.transform，geojson-map 归 task.lookup|
|P09|geography|all|suyh1/geography/tools/coord-convert|tools/geo-coordinates|task.analyze|地理、数据|计算距离与方位。coord-convert 归 task.transform，geojson-map 归 task.lookup|
|P09|geography|all|suyh1/geography/tools/geojson-map|tools/geo-coordinates|task.analyze|地理、数据|计算距离与方位。coord-convert 归 task.transform，geojson-map 归 task.lookup|
|P10|mock-data|all|suyh1/mock-data/tools/mock-data|tools/mock-data|task.create|数据、接口|生成测试数据。mock 工作区归 task.verify|
|P10|mock-data|all|suyh1/mock-data/workspaces/mock|tools/mock-data|task.create|数据、接口|生成测试数据。mock 工作区归 task.verify|
|P11|parquet|all|suyh1/parquet/tools/parquet-view|tools/parquet-view|task.lookup|数据、文件|查看字段与记录|
|P12|db-workbench|all|suyh1/db-workbench/workspaces/db-workbench|workspaces/db-workbench|task.manage|数据库|管理数据库和缓存对象|
|P13|sql-analysis|all|suyh1/sql-analysis/tools/mybatis-sql|tools/pg-plan|task.analyze|数据库、代码|分析计划与变更影响。mybatis-sql 和 sql-dialect 归 task.transform|
|P13|sql-analysis|all|suyh1/sql-analysis/tools/pg-plan|tools/pg-plan|task.analyze|数据库、代码|分析计划与变更影响。mybatis-sql 和 sql-dialect 归 task.transform|
|P13|sql-analysis|all|suyh1/sql-analysis/tools/sql-dialect|tools/pg-plan|task.analyze|数据库、代码|分析计划与变更影响。mybatis-sql 和 sql-dialect 归 task.transform|
|P13|sql-analysis|all|suyh1/sql-analysis/tools/ddl-impact|tools/pg-plan|task.analyze|数据库、代码|分析计划与变更影响。mybatis-sql 和 sql-dialect 归 task.transform|
|P14|sqlite-viewer|all|suyh1/sqlite-viewer/tools/sqlite-inspect|tools/sqlite-inspect|task.lookup|数据库、文件|只读查阅本地库|
|P15|font-inspector|all|suyh1/font-inspector/tools/font-inspect|tools/font-inspect|task.lookup|设计|查阅字重和字符覆盖|
|P16|image-tools|all|suyh1/image-tools/tools/image-compress|tools/image-compress|task.transform|设计、文件|压缩图片。pixel-diff 归 task.analyze，favicon-kit 归 task.create|
|P16|image-tools|all|suyh1/image-tools/tools/pixel-diff|tools/image-compress|task.transform|设计、文件|压缩图片。pixel-diff 归 task.analyze，favicon-kit 归 task.create|
|P16|image-tools|all|suyh1/image-tools/tools/favicon-kit|tools/image-compress|task.transform|设计、文件|压缩图片。pixel-diff 归 task.analyze，favicon-kit 归 task.create|
|P17|mermaid|all|suyh1/mermaid/tools/mermaid-diagram|tools/mermaid-diagram|task.create|设计、文档|生成可导出图表|
|P18|svg-optimizer|all|suyh1/svg-optimizer/tools/svg-optimize|tools/svg-optimize|task.transform|设计、文件|优化现有矢量图|
|P19|documents|all|suyh1/documents/workspaces/knowledge|workspaces/knowledge|task.manage|文档、协作|维护团队文档与版本|
|P19|documents|all|suyh1/documents/workspaces/dev-docs|workspaces/knowledge|task.manage|文档、协作|维护团队文档与版本|
|P20|linux-manual|all|suyh1/linux-manual/features/linux-manual|features/linux-manual|task.lookup|文档、运维|直接查阅手册|
|P21|project-todos|all|suyh1/project-todos/workspaces/project-todos|workspaces/project-todos|task.manage|协作|维护任务状态|
|P22|whiteboard|all|suyh1/whiteboard/workspaces/whiteboard|workspaces/whiteboard|task.manage|协作、设计|协同维护共享画布|
|P23|file-transfer|all|suyh1/file-transfer/protocols/ftp|protocols/ftp|task.connect|网络、文件|传输文件|
|P24|protocol-lab|all|suyh1/protocol-lab/workspaces/protocol-lab|workspaces/protocol-lab|task.verify|网络、接口|验证协议收发|
|P25|relay|all|suyh1/relay/workspaces/relay|workspaces/relay|task.connect|网络|建立并维护跨网通道|
|P26|remote-desktop|all|suyh1/remote-desktop/protocols/vnc|protocols/rdp|task.connect|网络、设备|打开远程会话|
|P26|remote-desktop|all|suyh1/remote-desktop/protocols/rdp|protocols/rdp|task.connect|网络、设备|打开远程会话|
|P27|telnet|all|suyh1/telnet/protocols/telnet|protocols/telnet|task.connect|网络、设备|打开终端会话|
|P28|traffic-proxy|all|suyh1/traffic-proxy/workspaces/traffic-proxy|workspaces/traffic-proxy|task.verify|网络、接口|调试请求并模拟故障|
|P29|audit-release|all|suyh1/audit-release/workspaces/audit-release|workspaces/audit-release|task.manage|运维、协作|跟踪发布与审批|
|P30|containers|all|suyh1/containers/workspaces/containers|workspaces/containers|task.run|运维|控制容器服务|
|P31|cron-jobs|all|suyh1/cron-jobs/workspaces/cron-jobs|workspaces/cron-jobs|task.run|运维|按计划执行作业|
|P32|incident-blackbox|all|suyh1/incident-blackbox/workspaces/incident-blackbox|workspaces/incident-blackbox|task.analyze|运维|形成故障复盘报告|
|P33|runbooks|all|suyh1/runbooks/workspaces/runbooks|workspaces/runbooks|task.run|运维|运行运维脚本并记录结果|
|P34|terminal-tools|all|suyh1/terminal-tools/features/terminal-tools|features/terminal-tools|experience.interaction|DevKit、运维|增强当前终端的查找与操作|
|P35|env-vault|all|suyh1/env-vault/workspaces/env-vault|workspaces/env-vault|task.protect|安全、运维|保护和按授权读取凭据|
|P36|fleet-radar|all|suyh1/fleet-radar/workspaces/fleet-radar|workspaces/fleet-radar|task.verify|安全、运维|核对多机基线|
|P37|serial-driver-win32-x64|win32-x64|suyh1/serial-driver/protocols/serial|protocols/serial|support.runtime|设备|为串口功能提供本机驱动，4 个平台包|
|P37|serial-driver-linux-x64|linux-x64|suyh1/serial-driver/protocols/serial|protocols/serial|support.runtime|设备|为串口功能提供本机驱动，4 个平台包|
|P37|serial-driver-linux-arm64|linux-arm64|suyh1/serial-driver/protocols/serial|protocols/serial|support.runtime|设备|为串口功能提供本机驱动，4 个平台包|
|P37|serial-driver-darwin-arm64|darwin-arm64|suyh1/serial-driver/protocols/serial|protocols/serial|support.runtime|设备|为串口功能提供本机驱动，4 个平台包|
|P38|ssh-node-win32-x64|win32-x64|suyh1/ssh-node/features/ssh-node-v1|features/ssh-node-v1|support.runtime|运维|为目标主机提供执行环境，3 个平台包|
|P38|ssh-node-linux-x64|linux-x64|suyh1/ssh-node/features/ssh-node-v1|features/ssh-node-v1|support.runtime|运维|为目标主机提供执行环境，3 个平台包|
|P38|ssh-node-linux-arm64|linux-arm64|suyh1/ssh-node/features/ssh-node-v1|features/ssh-node-v1|support.runtime|运维|为目标主机提供执行环境，3 个平台包|
