import type * as React from 'react'
import type { AppApi } from '@shared/api'

declare global {
  interface Window {
    api: AppApi
  }

  // React 19 将 JSX 命名空间移入 React.JSX，这里恢复全局 JSX 以兼容组件返回类型写法
  namespace JSX {
    type Element = React.JSX.Element
    type ElementClass = React.JSX.ElementClass
    type ElementAttributesProperty = React.JSX.ElementAttributesProperty
    type ElementChildrenAttribute = React.JSX.ElementChildrenAttribute
    type IntrinsicAttributes = React.JSX.IntrinsicAttributes
    type IntrinsicClassAttributes<T> = React.JSX.IntrinsicClassAttributes<T>
    type IntrinsicElements = React.JSX.IntrinsicElements
  }
}

export {}

