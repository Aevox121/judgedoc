# 星际征途 — 已有系统概述

> 本文档供评审Agent参考，了解项目已有系统的核心接口和约束。

## 1. 战斗系统

### 核心架构
- 采用**状态同步**（服务端权威模式），客户端发送操作指令，服务端运算并下发状态快照
- 战斗服独立部署，通过战斗网关与主服通信
- 支持 PvE（关卡、副本）和 PvP（1v1、3v3竞技场）

### 关键接口
- `BattleService.CreateBattle(config)` — 创建战斗实例，返回 battleId
- `BattleService.JoinBattle(battleId, playerInfo)` — 玩家加入战斗
- `BattleService.EndBattle(battleId)` — 结束战斗，返回结算数据
- 战斗结算数据结构：`{winner, losers, rewards[], stats[]}`

### 约束
- 当前最大支持 **6v6**（12人同场），更大规模未验证
- 战斗服单实例承载上限约 **50场并发**（6v6规模）
- 断线重连支持：玩家断线后60秒内可重连，超时由AI接管
- 战斗录像支持：所有战斗自动录制操作序列，可回放

## 2. 背包系统

### 核心架构
- 统一的道具管理系统，所有物品通过 ItemId + Count 管理
- 支持堆叠/不可堆叠道具、有效期道具、绑定道具

### 关键接口
- `BagService.AddItem(playerId, itemId, count, source)` — 添加道具，source 用于追踪来源
- `BagService.RemoveItem(playerId, itemId, count, reason)` — 移除道具
- `BagService.GetItems(playerId, filter)` — 查询道具列表
- 所有道具变更自动记录日志，支持运营查询和回滚

### 约束
- 单玩家背包上限 **500格**
- 道具发放必须通过 BagService，禁止直接写DB
- 支持批量发放（事务性保证）

## 3. 任务系统

### 核心架构
- 事件驱动：游戏内各种行为触发事件，任务系统监听事件并更新进度
- 支持任务类型：主线、支线、日常、周常、成就、活动任务

### 关键接口
- `QuestService.TriggerEvent(playerId, eventType, params)` — 触发事件
- `QuestService.ClaimReward(playerId, questId)` — 领取任务奖励
- 事件类型枚举：`BATTLE_WIN, BATTLE_LOSE, ITEM_GAIN, LEVEL_UP, GUILD_ACTION, ...`

### 约束
- 新增事件类型需要在枚举中注册
- 任务配置走热更新配置表

## 4. 社交系统

### 核心架构
- 好友关系、黑名单、最近联系人
- 聊天频道：世界、联盟、私聊、队伍
- 消息存储：最近100条/频道

### 关键接口
- `ChatService.SendMessage(channel, senderId, content, extra)` — 发送消息
- `ChatService.GetHistory(channel, offset, limit)` — 获取历史消息
- `SocialService.ShareContent(playerId, targetChannel, contentType, data)` — 分享内容到频道

### 约束
- 消息长度上限 500字符
- 分享内容支持类型：文本、图片、战报卡片
- 聊天频道可扩展，新增频道需注册

## 5. 公会系统

### 核心架构
- 公会管理：创建、解散、加入、退出、踢人、转让
- 公会等级和经验：通过成员活跃度和公会任务升级
- 公会资金：成员捐献和公会活动产出，用于公会升级和功能解锁
- 公会科技：消耗公会资金研究，为全体成员提供属性加成

### 关键接口
- `GuildService.GetGuildInfo(guildId)` — 获取公会信息（等级、资金、成员列表等）
- `GuildService.ModifyFund(guildId, amount, reason)` — 修改公会资金（正数增加，负数扣除）
- `GuildService.GetMembers(guildId, filter)` — 获取成员列表，支持按权限/在线状态筛选
- `GuildService.CheckPermission(playerId, action)` — 权限检查
- 权限角色：盟主、副盟主（最多5人）、精英、成员

### 约束
- 公会成员上限 **100人**
- 公会资金修改需要**分布式锁**，防止并发冲突
- 公会资金变更自动记录日志
- 盟主连续7天不登录自动转让给最活跃副盟主

## 6. 邮件系统

### 核心架构
- 支持系统邮件（全服/定向）和玩家间邮件
- 支持附件（道具发放通道之一）
- 邮件有效期30天，过期自动清理

### 关键接口
- `MailService.SendMail(targetId, title, content, attachments[])` — 发送邮件
- `MailService.SendBatchMail(targetIds[], template, params)` — 批量发送（用于系统奖励）
- `MailService.ClaimAttachment(playerId, mailId)` — 领取附件（内部调用 BagService.AddItem）

### 约束
- 单玩家邮箱上限 **200封**
- 批量发送有频率限制：每分钟最多 10000 封
- 附件领取有防重机制
- 支持运营后台发送全服邮件和定向邮件
