// 基于浏览器原生 MessageChannel 实现的双向消息通信工具类，专门用于封装 JSON-RPC 协议的消息收发，是前端跨上下文（如主线程 / Worker、iframe、主进程 / 渲染进程）通信的通用封装。

import type { JsonRpcMessage } from "../protocol/types.js";

// 定义消息处理函数类型
export type RemoteMessageHandler = (message: JsonRpcMessage) => void;
// MessageChannelTransport 类, 用于发送和接收消息

// 封装 MessagePort，提供收发消息、注册回调、关闭通道的统一 API
export class MessageChannelTransport {
  private handler?: RemoteMessageHandler;

  constructor(private readonly port: MessagePort) {
    this.port.onmessage = (event: MessageEvent<JsonRpcMessage>) => {
      this.handler?.(event.data);
    };
  }

  start() {
    this.port.start();
  }

  send(message: JsonRpcMessage) {
    this.port.postMessage(message);
  }

  onMessage(handler: RemoteMessageHandler) {
    this.handler = handler;
  }

  close() {
    this.port.close();
  }
}

// 工厂函数快速生成一对互通的通信实例
export function createMessageChannelTransportPair() {
  const channel = new MessageChannel();
  // 创建一对 MessageChannelTransport，分别用于客户端和服务端，实现双向通信
  return {
    clientTransport: new MessageChannelTransport(channel.port1),
    serverTransport: new MessageChannelTransport(channel.port2),
  };
}
