---
title: Unknown new VS.NET 2005 feature - Calling Delegate.Invoke directly
date: "2006-02-16"
layout: post
categories: dotnet
tags: dotnet
url: "/dotnet/2006/02/16/unknown-new-vs-net-2005-feature-calling-delegate-invoke-directly.html"
legacyUrls: ["/dotnet/2006/02/15/unknown-new-vs-net-2005-feature-calling-delegate-invoke-directly.html"]
---

So, at the GNET2 last week, I found out that you can now call `Delegate.Invoke` instead of using the C# functor syntax.  This makes code much more readable IMO --

```csharp
delegate void MyCallback(string msg);  
...  
MyCallback callback;  
...  
callback += delegate(string msg) { Console.WriteLine(msg); };  
...  
callback.Invoke("Hello"); // instead of callback("Hello");
```

Very nice.
