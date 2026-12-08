# 拍照估算

从首页「记录进食」或记录页「添加膳食」打开弹窗。拍照或选图后，识图结果会预填餐名、热量、蛋白质、碳水和脂肪。核对并保存后才新增一条膳食记录。份量和用油很难从照片判断，估值可手动修改。

## 在原 Vercel 项目启用

1. 在项目所属账户确认使用 [Vercel Hobby](https://vercel.com/docs/plans/hobby)，并启用[系统环境变量](https://vercel.com/docs/environment-variables/system-environment-variables#enable-system-environment-variables)。继续部署到原来的网址，以便手机访问同一份本机记录。
2. 在未充值、未绑付款方式且未配置 BYOK 的 [OpenRouter](https://openrouter.ai/settings/keys) 个人账户创建一个专用 API 密钥。不要开启自动充值或输入内容日志。
3. 在原 Vercel 项目的生产环境变量中配置下表。然后重新部署。不要把密钥或口令提交到仓库，也不要把识图密钥填到手机里。

| 环境变量 | 值 |
| --- | --- |
| `FATLOSS_OPENROUTER_API_KEY` | 上一步的专用密钥，仅服务端读取 |
| `FATLOSS_PHOTO_ACCESS_CODE` | 用 `openssl rand -hex 16` 生成的专用口令，仅服务端读取 |
| `VITE_FATLOSS_PHOTO_HOBBY_ENABLED` | 确认项目仍在 Hobby 且识图账户为免费账户后才设为 `1` |

首次拍照时在 App 输入拍照口令。成功后这个设备会记住口令。首次线上验收可用不含私人信息的餐盘照片，再到 OpenRouter 的 Activity 核对费用为 0。

## 费用、照片与关闭方式

- 入口默认隐藏。服务器核对免费账户和当日余额后才将照片发送给 OpenRouter。请求固定走 [免费路由](https://openrouter.ai/openrouter/free)，并把四项[推理单价上限](https://openrouter.ai/docs/guides/routing/provider-selection#max-price)设为 0。限额、网络或模型不可用时可手填。
- 识图前会在手机上缩放并重新编码，原图及其位置等元数据留在手机。App 不保存照片，不上传既有记录。确认的膳食数值继续存在本机；JSON 备份保留各餐四项数值，CSV 只带每日汇总。备份不包含拍照口令。
- Hobby 套餐由 Vercel 管理，应用无法从运行环境读取实际套餐。改用可能计费的套餐前应撤销这把专用识图密钥、关闭旧的识图部署，并移除启用开关后重新部署。仅删除环境变量不会影响已构建的版本。
